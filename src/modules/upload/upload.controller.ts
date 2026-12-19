import type { Request, Response } from 'express';
import { AppError } from '../../lib/http-error.js';
import {
  resolveUploadFolder,
  uploadImageBuffer,
} from './upload.service.js';

export async function uploadImage(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    throw new AppError(
      400,
      'MISSING_FILE',
      'Image file is required under the "image" form field.'
    );
  }

  const folder = resolveUploadFolder(req.body?.folder ?? req.query.folder);
  const uploaded = await uploadImageBuffer(req.file.buffer, folder);

  res.status(201).json({
    success: true,
    data: uploaded,
  });
}
