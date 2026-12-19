import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission, requirePortal } from '../../middleware/authorize.js';
import * as controller from './orders.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));

router.get('/', requirePermission('orders', 'view'), asyncHandler(controller.list));
router.get('/:id', requirePermission('orders', 'view'), asyncHandler(controller.getOne));

export default router;
