import { Router } from 'express';
import path from 'path';
import { authenticate } from '../../middleware/auth.js';
import { requirePortal } from '../../middleware/authorize.js';
import {
  uploadSingle,
  handleMulterError,
  publicAssetUrl,
  ASSETS_ROOT,
} from '../../middleware/upload.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';

const ALLOWED_FOLDERS = new Set(['products', 'affiliates', 'pharmacies', 'providers', 'general']);

const router = Router();
router.use(authenticate, requirePortal('admin'));

/**
 * POST /api/v1/uploads/:folder
 * multipart field name: "file"
 * folders: products | affiliates | pharmacies | providers | general
 */
router.post(
  '/:folder',
  (req, res, next) => {
    const folder = req.params.folder;
    if (!ALLOWED_FOLDERS.has(folder)) {
      return next(new ApiError(400, `Invalid upload folder. Use: ${[...ALLOWED_FOLDERS].join(', ')}`));
    }
    return uploadSingle(folder, 'file')(req, res, (err) => handleMulterError(err, req, res, next));
  },
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'No file uploaded. Send multipart field "file".');

    const folder = req.params.folder;
    const url = publicAssetUrl(folder, req.file.filename);

    res.status(201).json({
      success: true,
      data: {
        url,
        folder,
        filename: req.file.filename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        absolutePath: path.join(ASSETS_ROOT, folder, req.file.filename),
      },
    });
  })
);

export default router;
