import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { ApiError } from '../utils/ApiError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Absolute path: backend/assets */
export const ASSETS_ROOT = path.resolve(__dirname, '../../assets');

const FOLDERS = {
  products: path.join(ASSETS_ROOT, 'products'),
  affiliates: path.join(ASSETS_ROOT, 'affiliates'),
  pharmacies: path.join(ASSETS_ROOT, 'pharmacies'),
  providers: path.join(ASSETS_ROOT, 'providers'),
  general: path.join(ASSETS_ROOT, 'general'),
};

for (const dir of Object.values(FOLDERS)) {
  fs.mkdirSync(dir, { recursive: true });
}

const IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

function safeName(original) {
  const ext = path.extname(original || '').toLowerCase().slice(0, 10);
  const base = path
    .basename(original || 'file', ext)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base || 'file'}${ext}`;
}

function storageFor(folderKey) {
  const dest = FOLDERS[folderKey] || FOLDERS.general;
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dest),
    filename: (_req, file, cb) => cb(null, safeName(file.originalname)),
  });
}

function fileFilter(_req, file, cb) {
  if (!IMAGE_MIME.has(file.mimetype)) {
    return cb(new ApiError(400, `Unsupported file type: ${file.mimetype}. Use jpg, png, webp, gif, or svg.`));
  }
  cb(null, true);
}

/**
 * @param {'products'|'affiliates'|'pharmacies'|'providers'|'general'} folder
 * @param {string} fieldName
 */
export function uploadSingle(folder = 'general', fieldName = 'file') {
  return multer({
    storage: storageFor(folder),
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  }).single(fieldName);
}

/**
 * @param {'products'|'affiliates'|'pharmacies'|'providers'|'general'} folder
 * @param {string} fieldName
 * @param {number} maxCount
 */
export function uploadMany(folder = 'general', fieldName = 'files', maxCount = 8) {
  return multer({
    storage: storageFor(folder),
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 },
  }).array(fieldName, maxCount);
}

/** Public URL path for a saved file under /assets/... */
export function publicAssetUrl(folderKey, filename) {
  return `/assets/${folderKey}/${filename}`;
}

export function handleMulterError(err, _req, _res, next) {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(400, 'File too large (max 5MB)'));
    }
    return next(new ApiError(400, err.message));
  }
  next(err);
}
