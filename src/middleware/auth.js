import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

async function loadAuthenticatedUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }

  const users = await query(
    `SELECT u.id, u.email, u.full_name, u.status, u.role_id,
            r.code AS role_code, r.label AS role_label, r.portal
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = :id
     LIMIT 1`,
    { id: payload.sub }
  );

  const user = users[0];
  if (!user || user.status === 'disabled') {
    throw new ApiError(401, 'Account is disabled or not found');
  }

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
    roleId: user.role_id,
    roleCode: user.role_code,
    roleLabel: user.role_label,
    portal: user.portal,
    permissions: new Set(perms.map((p) => p.perm_key)),
  };
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required');
  }

  req.user = await loadAuthenticatedUser(header.slice(7));
  next();
});

export const authenticateOptional = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    req.user = null;
    next();
    return;
  }

  req.user = await loadAuthenticatedUser(header.slice(7));
  next();
});
