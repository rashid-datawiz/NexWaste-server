import { z } from 'zod';
import { AppError } from '../../lib/http-error.js';
import { assertObjectId, escapeRegex, slugify } from '../../lib/validation.js';
import {
  CollectionRequestModel,
  RecyclingCenterModel,
  ServiceAreaModel,
  WasteCategoryModel,
} from '../../models/index.js';

// --- Waste Category Schemas & Operations ---

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2, 'Category name is required.').max(100),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens.')
      .optional(),
    description: z.string().trim().min(5, 'Description is required.').max(1000),
    image: z.string().trim().url('Category image must be a valid URL.'),
    acceptedExamples: z.array(z.string().trim().min(1)).default([]),
    pricePerKg: z.coerce.number().min(0, 'Price per kg must be 0 or greater.'),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateCategorySchema = createCategorySchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export interface CatalogFilter {
  search?: string;
  isActive?: boolean;
  city?: string;
}

export async function listAllCategories(filter: CatalogFilter = {}) {
  const query: Record<string, unknown> = {};
  if (filter.isActive !== undefined) {
    query.isActive = filter.isActive;
  }
  if (filter.search) {
    const regex = new RegExp(escapeRegex(filter.search), 'i');
    query.$or = [{ name: regex }, { description: regex }, { slug: regex }];
  }

  return WasteCategoryModel.find(query).sort({ createdAt: -1 }).lean();
}

export async function getCategoryById(id: string) {
  assertObjectId(id, 'category ID');
  const category = await WasteCategoryModel.findById(id).lean();
  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Waste category not found.');
  }
  return category;
}

export async function createCategory(
  input: z.infer<typeof createCategorySchema>
) {
  const computedSlug = input.slug ? slugify(input.slug) : slugify(input.name);
  if (!computedSlug) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Unable to generate a valid slug from category name.');
  }

  const created = await WasteCategoryModel.create({
    ...input,
    slug: computedSlug,
  });

  return created.toObject();
}

export async function updateCategory(
  id: string,
  input: z.infer<typeof updateCategorySchema>
) {
  assertObjectId(id, 'category ID');

  const updatePayload: Record<string, unknown> = { ...input };
  if (input.slug !== undefined) {
    updatePayload.slug = slugify(input.slug);
  } else if (input.name !== undefined && input.slug === undefined) {
    // Keep existing slug unless explicitly updated so links stay stable.
  }

  const updated = await WasteCategoryModel.findByIdAndUpdate(
    id,
    { $set: updatePayload },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Waste category not found.');
  }

  return updated;
}

export async function deleteOrDeactivateCategory(id: string) {
  assertObjectId(id, 'category ID');

  const existing = await WasteCategoryModel.findById(id);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Waste category not found.');
  }

  const isReferenced = await CollectionRequestModel.exists({
    'items.categoryId': existing._id,
  });

  if (isReferenced) {
    existing.isActive = false;
    await existing.save();
    return {
      action: 'DEACTIVATED' as const,
      message:
        'Waste category is referenced by existing collection requests and was deactivated instead.',
      data: existing.toObject(),
    };
  }

  await existing.deleteOne();
  return {
    action: 'DELETED' as const,
    message: 'Waste category permanently deleted.',
    data: existing.toObject(),
  };
}

// --- Service Area Schemas & Operations ---

export const createAreaSchema = z
  .object({
    name: z.string().trim().min(2, 'Area name is required.').max(100),
    city: z.string().trim().min(2, 'City or district is required.').max(100),
    description: z.string().trim().max(500).default(''),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateAreaSchema = createAreaSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export async function listAllAreas(filter: CatalogFilter = {}) {
  const query: Record<string, unknown> = {};
  if (filter.isActive !== undefined) {
    query.isActive = filter.isActive;
  }
  if (filter.city) {
    query.city = new RegExp(`^${escapeRegex(filter.city)}$`, 'i');
  }
  if (filter.search) {
    const regex = new RegExp(escapeRegex(filter.search), 'i');
    query.$or = [{ name: regex }, { city: regex }, { description: regex }];
  }

  return ServiceAreaModel.find(query).sort({ city: 1, name: 1 }).lean();
}

export async function getAreaById(id: string) {
  assertObjectId(id, 'service area ID');
  const area = await ServiceAreaModel.findById(id).lean();
  if (!area) {
    throw new AppError(404, 'NOT_FOUND', 'Service area not found.');
  }
  return area;
}

export async function createArea(input: z.infer<typeof createAreaSchema>) {
  const created = await ServiceAreaModel.create(input);
  return created.toObject();
}

export async function updateArea(
  id: string,
  input: z.infer<typeof updateAreaSchema>
) {
  assertObjectId(id, 'service area ID');

  const updated = await ServiceAreaModel.findByIdAndUpdate(
    id,
    { $set: input },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Service area not found.');
  }

  return updated;
}

export async function deleteOrDeactivateArea(id: string) {
  assertObjectId(id, 'service area ID');

  const existing = await ServiceAreaModel.findById(id);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Service area not found.');
  }

  const isReferenced = await CollectionRequestModel.exists({
    areaId: existing._id,
  });

  if (isReferenced) {
    existing.isActive = false;
    await existing.save();
    return {
      action: 'DEACTIVATED' as const,
      message:
        'Service area is referenced by existing collection requests and was deactivated instead.',
      data: existing.toObject(),
    };
  }

  await existing.deleteOne();
  return {
    action: 'DELETED' as const,
    message: 'Service area permanently deleted.',
    data: existing.toObject(),
  };
}

// --- Recycling Center Schemas & Operations ---

export const createRecyclingCenterSchema = z
  .object({
    name: z.string().trim().min(2, 'Recycling center name is required.').max(150),
    address: z.string().trim().min(5, 'Address is required.').max(300),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateRecyclingCenterSchema = createRecyclingCenterSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export async function listAllRecyclingCenters(filter: CatalogFilter = {}) {
  const query: Record<string, unknown> = {};
  if (filter.isActive !== undefined) {
    query.isActive = filter.isActive;
  }
  if (filter.search) {
    const regex = new RegExp(escapeRegex(filter.search), 'i');
    query.$or = [{ name: regex }, { address: regex }];
  }

  return RecyclingCenterModel.find(query).sort({ name: 1 }).lean();
}

export async function getRecyclingCenterById(id: string) {
  assertObjectId(id, 'recycling center ID');
  const center = await RecyclingCenterModel.findById(id).lean();
  if (!center) {
    throw new AppError(404, 'NOT_FOUND', 'Recycling center not found.');
  }
  return center;
}

export async function createRecyclingCenter(
  input: z.infer<typeof createRecyclingCenterSchema>
) {
  const created = await RecyclingCenterModel.create(input);
  return created.toObject();
}

export async function updateRecyclingCenter(
  id: string,
  input: z.infer<typeof updateRecyclingCenterSchema>
) {
  assertObjectId(id, 'recycling center ID');

  const updated = await RecyclingCenterModel.findByIdAndUpdate(
    id,
    { $set: input },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Recycling center not found.');
  }

  return updated;
}

export async function deleteOrDeactivateRecyclingCenter(id: string) {
  assertObjectId(id, 'recycling center ID');

  const existing = await RecyclingCenterModel.findById(id);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Recycling center not found.');
  }

  const isReferenced = await CollectionRequestModel.exists({
    'items.recyclingCenterId': existing._id,
  });

  if (isReferenced) {
    existing.isActive = false;
    await existing.save();
    return {
      action: 'DEACTIVATED' as const,
      message:
        'Recycling center is referenced by existing recycling records and was deactivated instead.',
      data: existing.toObject(),
    };
  }

  await existing.deleteOne();
  return {
    action: 'DELETED' as const,
    message: 'Recycling center permanently deleted.',
    data: existing.toObject(),
  };
}
