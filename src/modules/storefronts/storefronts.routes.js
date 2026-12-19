import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as controller from './storefronts.controller.js';

const router = Router();

router.get('/', asyncHandler(controller.byQuery));
router.get('/:subdomain', asyncHandler(controller.bySubdomain));

export default router;
