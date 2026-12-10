import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  createProviderSchema,
  updateProviderSchema,
  listProvidersQuerySchema,
} from './providers.validation.js';
import * as controller from './providers.controller.js';

const router = Router();

router.use(authenticate, requirePortal('admin'));

router.get(
  '/',
  requirePermission('providers', 'view'),
  validate(listProvidersQuerySchema, 'query'),
  asyncHandler(controller.list)
);

router.get(
  '/:id',
  requirePermission('providers', 'view'),
  asyncHandler(controller.getOne)
);

router.post(
  '/',
  requirePermission('providers', 'create'),
  validate(createProviderSchema),
  asyncHandler(controller.create)
);

router.patch(
  '/:id',
  requirePermission('providers', 'edit'),
  validate(updateProviderSchema),
  asyncHandler(controller.update)
);

router.delete(
  '/:id',
  requirePermission('providers', 'delete'),
  asyncHandler(controller.remove)
);

export default router;
