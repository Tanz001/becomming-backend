import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal } from '../../middleware/authorize.js';
import * as controller from '../orders/orders.controller.js';

const router = Router();
router.use(authenticate, requirePortal('admin'));
router.get('/', asyncHandler(controller.dashboard));

export default router;
