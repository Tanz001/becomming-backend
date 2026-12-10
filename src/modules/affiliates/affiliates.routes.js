import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  createAffiliateSchema,
  updateAffiliateSchema,
  listAffiliatesQuerySchema,
} from './affiliates.validation.js';
import * as controller from './affiliates.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

// Uses existing `partners` permission keys from seed (admin Partners module)
router.get('/', requirePermission('partners', 'view'), validate(listAffiliatesQuerySchema, 'query'), asyncHandler(controller.list));
router.get('/:id', requirePermission('partners', 'view'), asyncHandler(controller.getOne));
router.post('/', requirePermission('partners', 'create'), validate(createAffiliateSchema), asyncHandler(controller.create));
router.patch('/:id', requirePermission('partners', 'edit'), validate(updateAffiliateSchema), asyncHandler(controller.update));
router.delete('/:id', requirePermission('partners', 'delete'), asyncHandler(controller.remove));

export default router;
