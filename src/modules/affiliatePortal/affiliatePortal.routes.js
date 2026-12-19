import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uploadSingle, handleMulterError } from '../../middleware/upload.js';
import {
  updatePricesSchema,
  updateSettingsSchema,
  updateStorefrontSchema,
} from './affiliatePortal.validation.js';
import * as controller from './affiliatePortal.controller.js';

const router = Router();

router.use(authenticate, requirePortal('affiliate'));

router.get(
  '/dashboard',
  requirePermission('affiliate_portal', 'view'),
  asyncHandler(controller.dashboard)
);
router.get('/me', requirePermission('affiliate_portal', 'view'), asyncHandler(controller.me));
router.get(
  '/fees',
  requirePermission('affiliate_portal', 'view'),
  asyncHandler(controller.fees)
);
router.get(
  '/orders',
  requirePermission('affiliate_portal', 'view'),
  asyncHandler(controller.orders)
);
router.get(
  '/revenue',
  requirePermission('affiliate_portal', 'view'),
  asyncHandler(controller.revenue)
);
router.patch(
  '/storefront',
  requirePermission('affiliate_portal', 'edit'),
  validate(updateStorefrontSchema),
  asyncHandler(controller.updateStorefront)
);
router.post(
  '/logo',
  requirePermission('affiliate_portal', 'edit'),
  (req, res, next) => uploadSingle('affiliates', 'file')(req, res, (err) => handleMulterError(err, req, res, next)),
  asyncHandler(controller.uploadLogo)
);
router.patch(
  '/prices',
  requirePermission('affiliate_portal', 'edit'),
  validate(updatePricesSchema),
  asyncHandler(controller.updatePrices)
);
router.patch(
  '/settings',
  requirePermission('affiliate_portal', 'edit'),
  validate(updateSettingsSchema),
  asyncHandler(controller.updateSettings)
);

export default router;
