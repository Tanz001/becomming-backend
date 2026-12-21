import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { patientSignupContextSchema, patientSignupSchema } from './patientSignup.validation.js';
import * as controller from './patientSignup.controller.js';

const router = Router();

router.get('/context', validate(patientSignupContextSchema, 'query'), asyncHandler(controller.context));
router.post('/', validate(patientSignupSchema), asyncHandler(controller.signup));

export default router;
