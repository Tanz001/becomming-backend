import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { affiliateSignupSchema } from './affiliateSignup.validation.js';
import * as controller from './affiliateSignup.controller.js';

const router = Router();

router.get('/offer', asyncHandler(controller.offer));
router.post('/', validate(affiliateSignupSchema), asyncHandler(controller.signup));
router.post(
  '/paypal/orders',
  authenticate,
  requirePortal('affiliate'),
  asyncHandler(controller.createPayPalOrder)
);
router.post(
  '/paypal/orders/:paypalOrderId/capture',
  authenticate,
  requirePortal('affiliate'),
  asyncHandler(controller.capturePayPalOrder)
);

export default router;
