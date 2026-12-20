import type { Request, Response } from 'express';
import { getAdminDashboardSummary } from './admin-dashboard.service.js';

export async function getAdminDashboardHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const data = await getAdminDashboardSummary();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, data });
}
