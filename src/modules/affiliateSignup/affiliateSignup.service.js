import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { createAffiliate, getAffiliateById } from '../affiliates/affiliates.service.js';
import { login } from '../auth/auth.service.js';
import { getAffiliateFees } from '../settings/settings.service.js';
import {
  capturePayPalOrder,
  createPayPalOrder,
  paypalPublicConfig,
} from '../../integrations/paypal/client.js';

function money(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function isMissingColumn(err) {
  return err?.code === 'ER_BAD_FIELD_ERROR';
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

async function uniqueCode(name) {
  const base = slugify(name).replace(/-/g, '').slice(0, 10).toUpperCase() || 'AFFILIATE';
  for (let i = 0; i < 25; i += 1) {
    const code = i === 0 ? base : `${base}${i + 1}`.slice(0, 40);
    const rows = await query(`SELECT id FROM affiliates WHERE code = :code LIMIT 1`, { code });
    if (!rows[0]) return code;
  }
  return `${base}${Date.now().toString().slice(-4)}`.slice(0, 40);
}

async function uniqueSubdomain(preferred, code) {
  const base = slugify(preferred) || slugify(code) || 'partner';
  for (let i = 0; i < 25; i += 1) {
    const subdomain = i === 0 ? base : `${base}-${i + 1}`.slice(0, 40);
    const rows = await query(
      `SELECT affiliate_id FROM affiliate_storefronts WHERE subdomain = :subdomain LIMIT 1`,
      { subdomain }
    );
    if (!rows[0]) return subdomain;
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

async function readSetupState(affiliateId) {
  try {
    const rows = await query(
      `SELECT id, status, setup_fee_paid, setup_fee_amount, setup_paypal_order_id
       FROM affiliates WHERE id = :id LIMIT 1`,
      { id: affiliateId }
    );
    return rows[0] || null;
  } catch (err) {
    if (isMissingColumn(err)) {
      throw new ApiError(503, 'Apply migration 010_affiliate_signup.sql before collecting setup fees');
    }
    throw err;
  }
}

export async function getSignupOffer() {
  const fees = await getAffiliateFees();
  return {
    ...fees,
    paypal: paypalPublicConfig(),
  };
}

export async function signupAffiliate(input) {
  const email = input.email.toLowerCase();
  const existingUser = await query(`SELECT id FROM users WHERE email = :email LIMIT 1`, { email });
  if (existingUser[0]) throw new ApiError(409, 'An account with that email already exists');

  const existingAffiliate = await query(`SELECT id FROM affiliates WHERE email = :email LIMIT 1`, {
    email,
  });
  if (existingAffiliate[0]) {
    throw new ApiError(409, 'An affiliate with that email already exists');
  }

  const roles = await query(`SELECT id FROM roles WHERE code = 'affiliate' LIMIT 1`);
  if (!roles[0]) throw new ApiError(500, 'Affiliate role is not configured');

  const fees = await getAffiliateFees();
  const code = await uniqueCode(input.name);
  const subdomain = await uniqueSubdomain(input.subdomain || code, code);
  const userId = uuidv4();
  const passwordHash = await bcrypt.hash(input.password, 10);

  await query(
    `INSERT INTO users (id, email, password_hash, full_name, role_id, status)
     VALUES (:id, :email, :passwordHash, :fullName, :roleId, 'active')`,
    {
      id: userId,
      email,
      passwordHash,
      fullName: input.contactName,
      roleId: roles[0].id,
    }
  );

  let affiliate;
  try {
    affiliate = await createAffiliate(
      {
        name: input.name,
        code,
        contactName: input.contactName,
        email,
        phone: input.phone || null,
        city: input.city,
        state: input.state,
        status: 'Pending',
        tier: 'Emerging',
        contractStart: new Date().toISOString().slice(0, 10),
        notes: 'Self-signup. Waiting for setup fee and admin approval.',
        storefront: {
          brandName: input.name,
          tagline: 'Care that meets you where you are',
          subdomain,
          primaryColor: '#0B0B10',
          accentColor: '#F5A623',
          supportEmail: email,
          isPublished: false,
        },
        account: {
          legalName: input.name,
          billingEmail: email,
          payoutMethod: 'paypal',
          payoutEmail: email,
        },
      },
      userId
    );

    await query(`UPDATE affiliates SET user_id = :userId WHERE id = :id`, {
      userId,
      id: affiliate.id,
    });

    try {
      await query(
        `UPDATE affiliates
         SET setup_fee_amount = :amount,
             setup_fee_paid = :paid
         WHERE id = :id`,
        {
          id: affiliate.id,
          amount: fees.setupFee.toFixed(2),
          paid: fees.setupFee <= 0 ? 1 : 0,
        }
      );
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
    }
  } catch (err) {
    await query(`DELETE FROM users WHERE id = :id`, { id: userId });
    throw err;
  }

  const session = await login(email, input.password, { skipAffiliateGate: true });
  const fresh = await getAffiliateById(affiliate.id);
  return {
    ...session,
    affiliate: {
      id: fresh.id,
      name: fresh.name,
      code: fresh.code,
      status: fresh.status,
      subdomain: fresh.storefront?.subdomain || subdomain,
      setupFee: fees.setupFee,
      monthlyFee: fees.monthlyFee,
      setupFeePaid: fees.setupFee <= 0,
    },
  };
}

async function affiliateForUser(userId) {
  const rows = await query(`SELECT id FROM affiliates WHERE user_id = :userId LIMIT 1`, { userId });
  if (!rows[0]) throw new ApiError(404, 'No affiliate profile is linked to this account');
  return rows[0].id;
}

export async function createSetupFeePayPalOrder(userId) {
  const affiliateId = await affiliateForUser(userId);
  const row = await readSetupState(affiliateId);
  if (!row) throw new ApiError(404, 'Affiliate not found');
  if (row.setup_fee_paid) throw new ApiError(409, 'Setup fee is already paid');

  const fees = await getAffiliateFees();
  const amount = money(row.setup_fee_amount ?? fees.setupFee);
  if (amount <= 0) {
    await query(`UPDATE affiliates SET setup_fee_paid = 1 WHERE id = :id`, { id: affiliateId });
    return { alreadyPaid: true, setupFee: 0 };
  }

  const paypalOrder = await createPayPalOrder(
    {
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: affiliateId,
          custom_id: affiliateId,
          description: 'Becoming affiliate account setup',
          amount: {
            currency_code: 'USD',
            value: amount.toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: 'Becoming',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
      },
    },
    `setup-${affiliateId}`
  );

  await query(`UPDATE affiliates SET setup_paypal_order_id = :paypalOrderId WHERE id = :id`, {
    paypalOrderId: paypalOrder.id,
    id: affiliateId,
  });

  return {
    paypalOrderId: paypalOrder.id,
    setupFee: amount,
    currency: 'USD',
  };
}

export async function captureSetupFeePayPalOrder(userId, paypalOrderId) {
  const affiliateId = await affiliateForUser(userId);
  const row = await readSetupState(affiliateId);
  if (!row) throw new ApiError(404, 'Affiliate not found');
  if (row.setup_fee_paid) {
    return { paid: true, setupFee: money(row.setup_fee_amount) };
  }
  if (row.setup_paypal_order_id && row.setup_paypal_order_id !== paypalOrderId) {
    throw new ApiError(409, 'This PayPal order does not match the affiliate setup fee');
  }

  const captured = await capturePayPalOrder(paypalOrderId, `setup-capture-${affiliateId}`);
  const capture = captured?.purchase_units?.[0]?.payments?.captures?.[0];
  const captureStatus = capture?.status || captured?.status;
  const paidAmount = Number(capture?.amount?.value || 0);
  const expected = money(row.setup_fee_amount);

  if (captured.status !== 'COMPLETED' || captureStatus !== 'COMPLETED') {
    throw new ApiError(402, 'PayPal payment was not completed');
  }
  if (money(paidAmount) !== expected) {
    throw new ApiError(409, 'Captured PayPal amount does not match the setup fee');
  }

  await query(
    `UPDATE affiliates
     SET setup_fee_paid = 1,
         setup_paypal_order_id = :paypalOrderId
     WHERE id = :id`,
    { paypalOrderId, id: affiliateId }
  );

  return { paid: true, setupFee: expected };
}
