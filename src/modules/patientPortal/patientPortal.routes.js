import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { listOrdersQuerySchema, updateSettingsSchema } from './patientPortal.validation.js';
import * as controller from './patientPortal.controller.js';

const router = Router();

router.use(authenticate, requirePortal('patient'));

router.get('/dashboard', requirePermission('patient_portal', 'view'), asyncHandler(controller.dashboard));
router.get('/me', requirePermission('patient_portal', 'view'), asyncHandler(controller.me));
router.get('/products', requirePermission('patient_portal', 'view'), asyncHandler(controller.products));
router.get('/catalog', requirePermission('patient_portal', 'view'), asyncHandler(controller.catalog));
router.get(
  '/orders',
  requirePermission('patient_portal', 'view'),
  validate(listOrdersQuerySchema, 'query'),
  asyncHandler(controller.orders)
);
router.get('/orders/:id', requirePermission('patient_portal', 'view'), asyncHandler(controller.order));
router.get(
  '/transactions',
  requirePermission('patient_portal', 'view'),
  asyncHandler(controller.transactions)
);
router.patch(
  '/settings',
  requirePermission('patient_portal', 'edit'),
  validate(updateSettingsSchema),
  asyncHandler(controller.updateSettings)
);

export default router;
