import type { Request, Response } from 'express';
import {
  createArea,
  createAreaSchema,
  createCategory,
  createCategorySchema,
  createRecyclingCenter,
  createRecyclingCenterSchema,
  deleteOrDeactivateArea,
  deleteOrDeactivateCategory,
  deleteOrDeactivateRecyclingCenter,
  getAreaById,
  getCategoryById,
  getRecyclingCenterById,
  listAllAreas,
  listAllCategories,
  listAllRecyclingCenters,
  updateArea,
  updateAreaSchema,
  updateCategory,
  updateCategorySchema,
  updateRecyclingCenter,
  updateRecyclingCenterSchema,
  type CatalogFilter,
} from './admin-catalog.service.js';

function parseCatalogFilter(query: Request['query']): CatalogFilter {
  const filter: CatalogFilter = {};

  if (typeof query.search === 'string' && query.search.trim()) {
    filter.search = query.search.trim();
  }
  if (typeof query.city === 'string' && query.city.trim()) {
    filter.city = query.city.trim();
  }
  if (query.isActive === 'true') {
    filter.isActive = true;
  } else if (query.isActive === 'false') {
    filter.isActive = false;
  }

  return filter;
}

// --- Waste Categories ---

export async function getAdminCategories(
  req: Request,
  res: Response
): Promise<void> {
  const data = await listAllCategories(parseCatalogFilter(req.query));
  res.json({ success: true, data });
}

export async function getAdminCategory(
  req: Request,
  res: Response
): Promise<void> {
  const data = await getCategoryById(String(req.params.id ?? ''));
  res.json({ success: true, data });
}

export async function postAdminCategory(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createCategorySchema.parse(req.body);
  const data = await createCategory(parsed);
  res.status(201).json({ success: true, data });
}

export async function patchAdminCategory(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = updateCategorySchema.parse(req.body);
  const data = await updateCategory(String(req.params.id ?? ''), parsed);
  res.json({ success: true, data });
}

export async function deleteAdminCategory(
  req: Request,
  res: Response
): Promise<void> {
  const result = await deleteOrDeactivateCategory(String(req.params.id ?? ''));
  res.json({
    success: true,
    action: result.action,
    message: result.message,
    data: result.data,
  });
}

// --- Service Areas ---

export async function getAdminAreas(
  req: Request,
  res: Response
): Promise<void> {
  const data = await listAllAreas(parseCatalogFilter(req.query));
  res.json({ success: true, data });
}

export async function getAdminArea(req: Request, res: Response): Promise<void> {
  const data = await getAreaById(String(req.params.id ?? ''));
  res.json({ success: true, data });
}

export async function postAdminArea(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createAreaSchema.parse(req.body);
  const data = await createArea(parsed);
  res.status(201).json({ success: true, data });
}

export async function patchAdminArea(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = updateAreaSchema.parse(req.body);
  const data = await updateArea(String(req.params.id ?? ''), parsed);
  res.json({ success: true, data });
}

export async function deleteAdminArea(
  req: Request,
  res: Response
): Promise<void> {
  const result = await deleteOrDeactivateArea(String(req.params.id ?? ''));
  res.json({
    success: true,
    action: result.action,
    message: result.message,
    data: result.data,
  });
}

// --- Recycling Centers ---

export async function getAdminRecyclingCenters(
  req: Request,
  res: Response
): Promise<void> {
  const data = await listAllRecyclingCenters(parseCatalogFilter(req.query));
  res.json({ success: true, data });
}

export async function getAdminRecyclingCenter(
  req: Request,
  res: Response
): Promise<void> {
  const data = await getRecyclingCenterById(String(req.params.id ?? ''));
  res.json({ success: true, data });
}

export async function postAdminRecyclingCenter(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createRecyclingCenterSchema.parse(req.body);
  const data = await createRecyclingCenter(parsed);
  res.status(201).json({ success: true, data });
}

export async function patchAdminRecyclingCenter(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = updateRecyclingCenterSchema.parse(req.body);
  const data = await updateRecyclingCenter(String(req.params.id ?? ''), parsed);
  res.json({ success: true, data });
}

export async function deleteAdminRecyclingCenter(
  req: Request,
  res: Response
): Promise<void> {
  const result = await deleteOrDeactivateRecyclingCenter(
    String(req.params.id ?? '')
  );
  res.json({
    success: true,
    action: result.action,
    message: result.message,
    data: result.data,
  });
}
