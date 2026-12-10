import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  createProductSchema,
  updateProductSchema,
  listProductsQuerySchema,
} from './products.validation.js';
import * as controller from './products.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

// Permission module key matches frontend ModuleKey `treatments`
router.get('/', requirePermission('treatments', 'view'), validate(listProductsQuerySchema, 'query'), asyncHandler(controller.list));
router.get('/:id', requirePermission('treatments', 'view'), asyncHandler(controller.getOne));
router.post('/', requirePermission('treatments', 'create'), validate(createProductSchema), asyncHandler(controller.create));
router.patch('/:id', requirePermission('treatments', 'edit'), validate(updateProductSchema), asyncHandler(controller.update));
router.delete('/:id', requirePermission('treatments', 'delete'), asyncHandler(controller.remove));

export default router;
