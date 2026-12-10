import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  createPharmacySchema,
  updatePharmacySchema,
  listPharmaciesQuerySchema,
} from './pharmacies.validation.js';
import * as controller from './pharmacies.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

router.get('/', requirePermission('pharmacies', 'view'), validate(listPharmaciesQuerySchema, 'query'), asyncHandler(controller.list));
router.get('/:id', requirePermission('pharmacies', 'view'), asyncHandler(controller.getOne));
router.post('/', requirePermission('pharmacies', 'create'), validate(createPharmacySchema), asyncHandler(controller.create));
router.patch('/:id', requirePermission('pharmacies', 'edit'), validate(updatePharmacySchema), asyncHandler(controller.update));
router.delete('/:id', requirePermission('pharmacies', 'delete'), asyncHandler(controller.remove));

export default router;
