import { z } from 'zod';
import { AppError } from '../../lib/http-error.js';
import { UserModel } from '../../models/index.js';

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100).optional(),
    phone: z.string().trim().min(6, 'Phone number must be at least 6 characters.').max(30).optional(),
    image: z.string().trim().url('Image must be a valid URL.').nullable().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.image !== undefined,
    { message: 'Provide at least one field (name, phone, or image) to update.' }
  );

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export async function getUserProfileById(userId: string) {
  const user = await UserModel.findById(userId)
    .select('name email phone image role isActive emailVerified createdAt updatedAt')
    .lean();

  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User profile not found.');
  }

  return user;
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput
) {
  const updateFields: Partial<UpdateProfileInput> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.image !== undefined) updateFields.image = input.image;

  const updated = await UserModel.findByIdAndUpdate(
    userId,
    { $set: updateFields },
    { new: true, runValidators: true }
  )
    .select('name email phone image role isActive emailVerified createdAt updatedAt')
    .lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'User profile not found.');
  }

  return updated;
}
