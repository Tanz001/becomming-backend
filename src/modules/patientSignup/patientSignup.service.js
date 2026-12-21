import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { login } from '../auth/auth.service.js';
import { getPublicStorefront } from '../storefronts/storefronts.service.js';

function missingSignupColumns(err) {
  return err?.code === 'ER_BAD_FIELD_ERROR' || err?.code === 'ER_NO_SUCH_TABLE';
}

export async function resolveSignupAttribution({ store, host } = {}) {
  const cleanStore = String(store || '').trim().toLowerCase();
  const cleanHost = String(host || '').trim();
  if (!cleanStore && !cleanHost) {
    return {
      source: 'landing',
      store: null,
      brandName: 'Becoming',
      affiliateId: null,
    };
  }

  const storefront = await getPublicStorefront({
    subdomain: cleanStore,
    host: cleanHost,
  });
  return {
    source: 'storefront',
    store: storefront.branding.subdomain || cleanStore,
    brandName: storefront.branding.brandName || 'Storefront',
    affiliateId: storefront.affiliateId,
  };
}

async function insertPatient(row) {
  try {
    await query(
      `INSERT INTO patients (
        id, user_id, email, first_name, last_name, phone,
        signup_source, signup_affiliate_id, signup_store
      ) VALUES (
        :id, :userId, :email, :firstName, :lastName, :phone,
        :signupSource, :signupAffiliateId, :signupStore
      )`,
      row
    );
  } catch (err) {
    if (!missingSignupColumns(err)) throw err;
    throw new ApiError(503, 'Apply migration 013_patient_signup.sql before creating patient accounts');
  }
}

export async function signupPatient(input) {
  const email = input.email.toLowerCase();
  const existingUser = await query(`SELECT id FROM users WHERE email = :email LIMIT 1`, { email });
  if (existingUser[0]) throw new ApiError(409, 'An account with that email already exists');

  const roles = await query(`SELECT id FROM roles WHERE code = 'patient' LIMIT 1`);
  if (!roles[0]) throw new ApiError(500, 'Patient role is not configured');

  const attribution = await resolveSignupAttribution({
    store: input.store,
    host: input.host,
  });

  const userId = uuidv4();
  const passwordHash = await bcrypt.hash(input.password, 10);
  const fullName = `${input.firstName} ${input.lastName}`.trim();

  await query(
    `INSERT INTO users (id, email, password_hash, full_name, role_id, status)
     VALUES (:id, :email, :passwordHash, :fullName, :roleId, 'active')`,
    {
      id: userId,
      email,
      passwordHash,
      fullName,
      roleId: roles[0].id,
    }
  );

  try {
    const existingPatient = await query(`SELECT * FROM patients WHERE email = :email LIMIT 1`, { email });
    if (existingPatient[0]) {
      if (existingPatient[0].user_id) {
        throw new ApiError(409, 'An account with that email already exists');
      }
      const keepStorefront =
        existingPatient[0].signup_source === 'storefront' && existingPatient[0].signup_affiliate_id;
      await query(
        `UPDATE patients
         SET user_id = :userId,
             first_name = :firstName,
             last_name = :lastName,
             phone = COALESCE(:phone, phone),
             signup_source = :signupSource,
             signup_affiliate_id = :signupAffiliateId,
             signup_store = :signupStore
         WHERE id = :id`,
        {
          id: existingPatient[0].id,
          userId,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone || null,
          signupSource: keepStorefront ? existingPatient[0].signup_source : attribution.source,
          signupAffiliateId: keepStorefront
            ? existingPatient[0].signup_affiliate_id
            : attribution.affiliateId,
          signupStore: keepStorefront ? existingPatient[0].signup_store : attribution.store,
        }
      );
    } else {
      await insertPatient({
        id: uuidv4(),
        userId,
        email,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone || null,
        signupSource: attribution.source,
        signupAffiliateId: attribution.affiliateId,
        signupStore: attribution.store,
      });
    }
  } catch (err) {
    await query(`DELETE FROM users WHERE id = :id`, { id: userId });
    throw err;
  }

  const session = await login(email, input.password);
  return {
    ...session,
    attribution,
  };
}
