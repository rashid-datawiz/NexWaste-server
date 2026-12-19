import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/http-error.js';

export const ALLOWED_UPLOAD_FOLDERS = [
  'categories',
  'profiles',
  'waste',
  'proofs',
  'general',
] as const;

export type UploadFolder = (typeof ALLOWED_UPLOAD_FOLDERS)[number];

export interface UploadedImageResult {
  url: string;
  publicId: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
}

let isCloudinaryConfigured = false;

function ensureCloudinaryConfigured(): void {
  if (
    !env.CLOUDINARY_CLOUD_NAME ||
    !env.CLOUDINARY_API_KEY ||
    !env.CLOUDINARY_API_SECRET
  ) {
    throw new AppError(
      503,
      'CLOUDINARY_NOT_CONFIGURED',
      'Image upload service is not configured. Please set Cloudinary environment variables.'
    );
  }

  if (!isCloudinaryConfigured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    isCloudinaryConfigured = true;
  }
}

export function resolveUploadFolder(value: unknown): UploadFolder {
  if (
    typeof value === 'string' &&
    (ALLOWED_UPLOAD_FOLDERS as readonly string[]).includes(value)
  ) {
    return value as UploadFolder;
  }
  return 'general';
}

export async function uploadImageBuffer(
  buffer: Buffer,
  folder: UploadFolder
): Promise<UploadedImageResult> {
  ensureCloudinaryConfigured();

  const result = await new Promise<UploadApiResponse>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `nexwaste/${folder}`,
        resource_type: 'image',
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      },
      (error, uploadResult) => {
        if (error || !uploadResult) {
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              error?.message ?? 'Failed to upload image to Cloudinary.'
            )
          );
          return;
        }
        resolve(uploadResult);
      }
    );

    uploadStream.end(buffer);
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    width: result.width,
    height: result.height,
    format: result.format,
    bytes: result.bytes,
  };
}
