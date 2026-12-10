import { ApiError } from '../utils/ApiError.js';
import { permissionKey } from '../constants/permissions.js';

export function requireRoles(...roleCodes) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required'));
    if (!roleCodes.includes(req.user.roleCode)) {
      return next(new ApiError(403, 'Insufficient role for this action'));
    }
    next();
  };
}

export function requirePermission(module, action) {
  const key = permissionKey(module, action);
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required'));
    if (req.user.roleCode === 'super_admin') return next();
    if (!req.user.permissions.has(key)) {
      return next(new ApiError(403, `Missing permission: ${key}`));
    }
    next();
  };
}

export function requirePortal(...portals) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required'));
    if (!portals.includes(req.user.portal)) {
      return next(new ApiError(403, 'This portal cannot access this resource'));
    }
    next();
  };
}
