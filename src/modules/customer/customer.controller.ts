import type { Request, Response } from 'express';
import { parsePagination } from '../../lib/validation.js';
import { getAuthenticatedUser } from '../../middleware/auth.middleware.js';
import {
  cancelCustomerRequest,
  createCollectionRequestSchema,
  createCustomerRequest,
  getCustomerDashboard,
  getCustomerRequestById,
  listCustomerPayments,
  listCustomerRequests,
  parseCustomerSortField,
  parseCustomerStatusFilter,
} from './customer.service.js';

export async function getCustomerDashboardHandler(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await getCustomerDashboard(user.id);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, data });
}

export async function postCustomerRequest(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const parsed = createCollectionRequestSchema.parse(req.body);
  const data = await createCustomerRequest(user.id, user.name, parsed);
  res.status(201).json({ success: true, data });
}

export async function getCustomerRequests(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const search =
    typeof req.query.search === 'string' && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const status = parseCustomerStatusFilter(req.query.status);
  const sortBy = parseCustomerSortField(req.query.sortBy);
  const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
  const pagination = parsePagination(
    req.query as Record<string, unknown>,
    10,
    100
  );

  const result = await listCustomerRequests(user.id, {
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

export async function getCustomerRequest(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await getCustomerRequestById(
    user.id,
    String(req.params.id ?? '')
  );
  res.json({ success: true, data });
}

export async function patchCancelCustomerRequest(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const data = await cancelCustomerRequest(
    user.id,
    user.name,
    String(req.params.id ?? '')
  );
  res.json({ success: true, data });
}

export async function getCustomerPayments(
  req: Request,
  res: Response
): Promise<void> {
  const user = getAuthenticatedUser(req);
  const pagination = parsePagination(
    req.query as Record<string, unknown>,
    10,
    100
  );

  const result = await listCustomerPayments(user.id, pagination);

  res.json({
    success: true,
    data: result.payments,
    pagination: result.pagination,
  });
}
