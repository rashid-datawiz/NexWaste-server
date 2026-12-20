import type { Request, Response } from 'express';
import { parsePagination } from '../../lib/validation.js';
import { getAuthenticatedUser } from '../../middleware/auth.middleware.js';
import {
  completeOperatorRequest,
  getOperatorDashboard,
  getOperatorRequestById,
  listOperatorRequests,
  parseOperatorSortField,
  parseOperatorStatusFilter,
  recordCollectionSchema,
  recordOperatorCollection,
  recordOperatorRecycling,
  recordRecyclingSchema,
  scheduleOperatorPickup,
  schedulePickupSchema,
} from './operator.service.js';

export async function getOperatorDashboardHandler(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await getOperatorDashboard(user.id);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, data });
}

export async function getOperatorRequests(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const search =
    typeof req.query.search === 'string' && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const status = parseOperatorStatusFilter(req.query.status);
  const sortBy = parseOperatorSortField(req.query.sortBy);
  const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
  const pagination = parsePagination(
    req.query as Record<string, unknown>,
    10,
    100
  );

  const result = await listOperatorRequests(user.id, {
    search,
    status,
    sortBy,
    sortOrder,
    pagination,
  });

  res.json({
    success: true,
    data: result.requests,
    pagination: result.pagination,
  });
}

export async function getOperatorRequest(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await getOperatorRequestById(
    user.id,
    String(req.params.id ?? '')
  );
  res.json({ success: true, data });
}

export async function patchOperatorSchedule(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const parsed = schedulePickupSchema.parse(req.body);
  const data = await scheduleOperatorPickup(
    user.id,
    String(req.params.id ?? ''),
    parsed
  );
  res.json({ success: true, data });
}

export async function patchOperatorCollect(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const parsed = recordCollectionSchema.parse(req.body);
  const data = await recordOperatorCollection(
    user.id,
    String(req.params.id ?? ''),
    parsed
  );
  res.json({ success: true, data });
}

export async function patchOperatorRecycling(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const parsed = recordRecyclingSchema.parse(req.body);
  const data = await recordOperatorRecycling(
    user.id,
    String(req.params.id ?? ''),
    parsed
  );
  res.json({ success: true, data });
}

export async function patchOperatorComplete(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await completeOperatorRequest(
    user.id,
    String(req.params.id ?? '')
  );
  res.json({ success: true, data });
}
