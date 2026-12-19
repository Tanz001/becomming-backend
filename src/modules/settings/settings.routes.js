import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { updateAffiliateFeesSchema } from './settings.validation.js';
import * as controller from './settings.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

router.get('/affiliate-fees', requirePermission('settings', 'view'), asyncHandler(controller.getFees));
router.patch(
  '/affiliate-fees',
  requirePermission('settings', 'edit'),
  validate(updateAffiliateFeesSchema),
  asyncHandler(controller.updateFees)
);

export default router;
