import type { Request, Response } from 'express';
import { parsePagination } from '../../lib/validation.js';
import {
  approveAdminRequest,
  approveRequestSchema,
  getAdminRequestById,
  listAdminRequests,
  parseAdminRequestSortField,
  parsePaymentStatusFilter,
  parseRequestStatusFilter,
  reassignAdminRequest,
  reassignRequestSchema,
  rejectAdminRequest,
  rejectRequestSchema,
} from './admin-request.service.js';

export async function getAdminRequests(
  req: Request,
  res: Response
): Promise<void> {
  const search =
    typeof req.query.search === 'string' && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const status = parseRequestStatusFilter(req.query.status);
  const paymentStatus = parsePaymentStatusFilter(req.query.paymentStatus);
  const areaId =
    typeof req.query.areaId === 'string' && req.query.areaId.trim()
      ? req.query.areaId.trim()
      : undefined;
  const operatorId =
    typeof req.query.operatorId === 'string' && req.query.operatorId.trim()
      ? req.query.operatorId.trim()
      : undefined;
  const sortBy = parseAdminRequestSortField(req.query.sortBy);
  const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
  const pagination = parsePagination(req.query as Record<string, unknown>, 10, 100);

  const result = await listAdminRequests({
    search,
    status,
    paymentStatus,
    areaId,
    operatorId,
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

export async function getAdminRequest(
  req: Request,
  res: Response
): Promise<void> {
  const data = await getAdminRequestById(String(req.params.id ?? ''));
  res.json({ success: true, data });
}

export async function patchApproveAdminRequest(
  req: Request,
  res: Response
): Promise<void> {
  const { operatorId } = approveRequestSchema.parse(req.body);
  const data = await approveAdminRequest(String(req.params.id ?? ''), operatorId);
  res.json({ success: true, data });
}

export async function patchReassignAdminRequest(
  req: Request,
  res: Response
): Promise<void> {
  const { operatorId } = reassignRequestSchema.parse(req.body);
  const data = await reassignAdminRequest(
    String(req.params.id ?? ''),
    operatorId
  );
  res.json({ success: true, data });
}

export async function patchRejectAdminRequest(
  req: Request,
  res: Response
): Promise<void> {
  const { rejectionReason } = rejectRequestSchema.parse(req.body);
  const data = await rejectAdminRequest(
    String(req.params.id ?? ''),
    rejectionReason
  );
  res.json({ success: true, data });
}
