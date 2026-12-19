import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { checkoutCartSchema } from './checkout.validation.js';
import * as controller from './checkout.controller.js';

const router = Router();

router.get('/paypal-config', asyncHandler(controller.config));
router.post('/paypal/orders', validate(checkoutCartSchema), asyncHandler(controller.createPayPalOrder));
router.post('/paypal/orders/:paypalOrderId/capture', asyncHandler(controller.capturePayPalOrder));

export default router;
