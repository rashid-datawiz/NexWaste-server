import type { Request, Response } from 'express';
import {
  listActiveCategories,
  listActiveRecyclingCenters,
  listActiveServiceAreas,
} from './public.service.js';

export async function getPublicCategories(
  _req: Request,
  res: Response
): Promise<void> {
  const categories = await listActiveCategories();
  res.json({ success: true, data: categories });
}

export async function getPublicAreas(
  _req: Request,
  res: Response
): Promise<void> {
  const areas = await listActiveServiceAreas();
  res.json({ success: true, data: areas });
}

export async function getPublicRecyclingCenters(
  _req: Request,
  res: Response
): Promise<void> {
  const centers = await listActiveRecyclingCenters();
  res.json({ success: true, data: centers });
}
