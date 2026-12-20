import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { listPaymentsQuerySchema } from './payments.validation.js';
import * as controller from './payments.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

router.get(
  '/',
  requirePermission('payments', 'view'),
  validate(listPaymentsQuerySchema, 'query'),
  asyncHandler(controller.list)
);

export default router;
