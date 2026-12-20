import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const UNDER_REVIEW_MESSAGE =
  'Your account is under review. You can sign in after admin approval.';

async function assertAffiliateLoginAllowed(user) {
  if (user.portal !== 'affiliate') return;
  try {
    const rows = await query(
      `SELECT status, setup_fee_paid
       FROM affiliates
       WHERE user_id = :userId
       LIMIT 1`,
      { userId: user.id }
    );
    const affiliate = rows[0];
    if (!affiliate) return;
    const paid = Number(affiliate.setup_fee_paid) === 1;
    if (affiliate.status === 'Pending' && !paid) return;
    if (affiliate.status === 'Pending') {
      throw new ApiError(403, UNDER_REVIEW_MESSAGE);
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      const rows = await query(
        `SELECT status FROM affiliates WHERE user_id = :userId LIMIT 1`,
        { userId: user.id }
      );
      if (rows[0]?.status === 'Pending') {
        throw new ApiError(403, UNDER_REVIEW_MESSAGE);
      }
      return;
    }
    throw err;
  }
}

export async function login(email, password, { skipAffiliateGate = false } = {}) {
  const rows = await query(
    `SELECT u.id, u.email, u.password_hash, u.full_name, u.status,
            r.id AS role_id, r.code AS role_code, r.label AS role_label, r.portal
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.email = :email
     LIMIT 1`,
    { email: email.toLowerCase() }
  );

  const user = rows[0];
  if (!user) throw new ApiError(401, 'Invalid email or password');
  if (user.status === 'disabled') throw new ApiError(403, 'Account is disabled');

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) throw new ApiError(401, 'Invalid email or password');

  if (!skipAffiliateGate) {
    await assertAffiliateLoginAllowed(user);
  }

  await query(`UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = :id`, {
    id: user.id,
  });

  const perms = await query(
    `SELECT CONCAT(p.module, ':', p.action) AS perm_key
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = :roleId`,
    { roleId: user.role_id }
  );

  const token = jwt.sign(
    { sub: user.id, role: user.role_code, portal: user.portal },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      status: user.status,
      roleCode: user.role_code,
      roleLabel: user.role_label,
      portal: user.portal,
      permissions: perms.map((p) => p.perm_key),
    },
  };
}

export async function changePassword(userId, { currentPassword, newPassword, confirmPassword }) {
  if (newPassword !== confirmPassword) {
    throw new ApiError(400, 'New password and confirmation do not match');
  }
  if (newPassword === currentPassword) {
    throw new ApiError(400, 'New password must be different from the current password');
  }

  const rows = await query(
    `SELECT id, password_hash, status FROM users WHERE id = :id LIMIT 1`,
    { id: userId }
  );
  const user = rows[0];
  if (!user) throw new ApiError(404, 'User not found');
  if (user.status === 'disabled') throw new ApiError(403, 'Account is disabled');

  const ok = await bcrypt.compare(currentPassword, user.password_hash);
  if (!ok) throw new ApiError(401, 'Current password is incorrect');

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await query(`UPDATE users SET password_hash = :passwordHash WHERE id = :id`, {
    id: userId,
    passwordHash,
  });

  return { changed: true };
}

export async function getMe(userId) {
  const rows = await query(
    `SELECT u.id, u.email, u.full_name, u.status,
            r.code AS role_code, r.label AS role_label, r.portal, r.id AS role_id
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = :id
     LIMIT 1`,
    { id: userId }
  );
  const user = rows[0];
  if (!user) throw new ApiError(404, 'User not found');

  const perms = await query(
    `SELECT CONCAT(p.module, ':', p.action) AS perm_key
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = :roleId`,
    { roleId: user.role_id }
  );

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    status: user.status,
    roleCode: user.role_code,
    roleLabel: user.role_label,
    portal: user.portal,
    permissions: perms.map((p) => p.perm_key),
  };
}
