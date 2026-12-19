import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middleware/auth.middleware.js';
import {
  getUserProfileById,
  updateProfileSchema,
  updateUserProfile,
} from './user.service.js';

export async function getMyProfile(req: Request, res: Response): Promise<void> {
  const user = getAuthenticatedUser(req);
  const profile = await getUserProfileById(user.id);
  res.json({ success: true, data: profile });
}

export async function patchMyProfile(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const parsed = updateProfileSchema.parse(req.body);
  const updated = await updateUserProfile(user.id, parsed);
  res.json({ success: true, data: updated });
}
