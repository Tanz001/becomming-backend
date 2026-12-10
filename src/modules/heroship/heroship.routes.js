import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal, requirePermission } from '../../middleware/authorize.js';
import * as controller from './heroship.controller.js';

const router = Router();

router.use(authenticate, requirePortal('admin'));

/** Smoke-test + inspect Heroship catalog / offerIds */
router.get('/catalog', requirePermission('treatments', 'view'), asyncHandler(controller.getCatalog));

/** Upsert Heroship offers into local products for admin Treatments UI */
router.post(
  '/sync-catalog',
  requirePermission('treatments', 'create'),
  asyncHandler(controller.syncCatalog)
);

export default router;
