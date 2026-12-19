import { Router } from 'express';
import multer from 'multer';
import { AppError } from '../../lib/http-error.js';
import { verifyJWT } from '../../middleware/auth.middleware.js';
import { uploadImage } from './upload.controller.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB per PROJECT_SPEC.md Section 1
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      callback(
        new AppError(
          400,
          'INVALID_FILE_TYPE',
          'Only JPEG, PNG, and WebP images are allowed.'
        )
      );
      return;
    }
    callback(null, true);
  },
});

export const uploadRouter = Router();

uploadRouter.post('/', verifyJWT, upload.single('image'), uploadImage);
