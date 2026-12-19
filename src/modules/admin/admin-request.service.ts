import mongoose from 'mongoose';
import { z } from 'zod';
import {
  PAYMENT_STATUSES,
  PRE_COLLECTION_STATUSES,
  REQUEST_STATUSES,
  type PaymentStatus,
  type RequestStatus,
} from '../../constants/enums.js';
import { AppError } from '../../lib/http-error.js';
import {
  assertObjectId,
  buildPaginationMeta,
  escapeRegex,
  type PaginationParams,
} from '../../lib/validation.js';
import {
  CollectionRequestModel,
  PaymentModel,
  UserModel,
} from '../../models/index.js';
import {
  createNotifications,
  type CreateNotificationInput,
} from '../notification/notification.service.js';

const SORT_FIELDS = [
  'createdAt',
  'preferredDate',
  'estimatedFee',
  'finalFee',
  'status',
] as const;

type SortField = (typeof SORT_FIELDS)[number];

export interface AdminRequestListQuery {
  search?: string;
  status?: RequestStatus;
  paymentStatus?: PaymentStatus;
  areaId?: string;
  operatorId?: string;
  sortBy?: SortField;
  sortOrder?: 'asc' | 'desc';
  pagination: PaginationParams;
}

export const approveRequestSchema = z
  .object({
    operatorId: z
      .string()
      .trim()
      .refine((v) => mongoose.Types.ObjectId.isValid(v), 'Valid operatorId is required.'),
  })
  .strict();

export const reassignRequestSchema = approveRequestSchema;

export const rejectRequestSchema = z
  .object({
    rejectionReason: z
      .string()
      .trim()
      .min(3, 'Rejection reason must be at least 3 characters.')
      .max(500),
  })
  .strict();

export function parseAdminRequestSortField(value: unknown): SortField {
  if (
    typeof value === 'string' &&
    (SORT_FIELDS as readonly string[]).includes(value)
  ) {
    return value as SortField;
  }
  return 'createdAt';
}

export function parseRequestStatusFilter(value: unknown): RequestStatus | undefined {
  if (value === undefined || value === '') return undefined;
  if (
    typeof value === 'string' &&
    (REQUEST_STATUSES as readonly string[]).includes(value)
  ) {
    return value as RequestStatus;
  }
  throw new AppError(400, 'VALIDATION_ERROR', `Invalid request status: ${String(value)}.`);
}

export function parsePaymentStatusFilter(value: unknown): PaymentStatus | undefined {
  if (value === undefined || value === '') return undefined;
  if (
    typeof value === 'string' &&
    (PAYMENT_STATUSES as readonly string[]).includes(value)
  ) {
    return value as PaymentStatus;
  }
  throw new AppError(400, 'VALIDATION_ERROR', `Invalid payment status: ${String(value)}.`);
}

async function ensureActiveOperator(operatorId: string) {
  assertObjectId(operatorId, 'operator ID');
  const operator = await UserModel.findOne({
    _id: operatorId,
    role: 'OPERATOR',
    isActive: true,
  })
    .select('name email phone')
    .lean();

  if (!operator) {
    throw new AppError(
      400,
      'INVALID_OPERATOR',
      'Selected operator was not found or is currently inactive.'
    );
  }
  return operator;
}

export async function listAdminRequests(params: AdminRequestListQuery) {
  const filter: Record<string, unknown> = {};

  if (params.status) {
    filter.status = params.status;
  }
  if (params.paymentStatus) {
    filter.paymentStatus = params.paymentStatus;
  }
  if (params.areaId) {
    assertObjectId(params.areaId, 'area ID');
    filter.areaId = new mongoose.Types.ObjectId(params.areaId);
  }
  if (params.operatorId) {
    assertObjectId(params.operatorId, 'operator ID');
    filter.operatorId = new mongoose.Types.ObjectId(params.operatorId);
  }

  if (params.search) {
    const regex = new RegExp(escapeRegex(params.search), 'i');
    const matchingCustomers = await UserModel.find({
      role: 'CUSTOMER',
      $or: [{ name: regex }, { email: regex }],
    })
      .select('_id')
      .lean();

    const customerIds = matchingCustomers.map((c) => c._id);
    filter.$or = [
      { requestNumber: regex },
      ...(customerIds.length > 0 ? [{ customerId: { $in: customerIds } }] : []),
    ];
  }

  const sortDirection = params.sortOrder === 'asc' ? 1 : -1;
  const sortField = params.sortBy ?? 'createdAt';

  const [requests, total] = await Promise.all([
    CollectionRequestModel.find(filter)
      .populate('customerId', 'name email phone image')
      .populate('operatorId', 'name email phone image')
      .populate('areaId', 'name city')
      .sort({ [sortField]: sortDirection })
      .skip(params.pagination.skip)
      .limit(params.pagination.limit)
      .lean(),
    CollectionRequestModel.countDocuments(filter),
  ]);

  return {
    requests,
    pagination: buildPaginationMeta(
      total,
      params.pagination.page,
      params.pagination.limit
    ),
  };
}

export async function getAdminRequestById(requestId: string) {
  assertObjectId(requestId, 'request ID');

  const [request, payments] = await Promise.all([
    CollectionRequestModel.findById(requestId)
      .populate('customerId', 'name email phone image')
      .populate('operatorId', 'name email phone image')
      .populate('areaId', 'name city description')
      .populate('items.categoryId', 'name slug image pricePerKg isActive')
      .populate('items.recyclingCenterId', 'name address isActive')
      .lean(),
    PaymentModel.find({ requestId }).sort({ createdAt: -1 }).lean(),
  ]);

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  return {
    ...request,
    payments,
  };
}

export async function approveAdminRequest(
  requestId: string,
  operatorId: string
) {
  assertObjectId(requestId, 'request ID');

  const [request, operator] = await Promise.all([
    CollectionRequestModel.findById(requestId),
    ensureActiveOperator(operatorId),
  ]);

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  if (request.status !== 'REQUESTED') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Only requests with status REQUESTED can be approved (current status: ${request.status}).`
    );
  }

  request.operatorId = new mongoose.Types.ObjectId(operatorId);
  request.status = 'APPROVED';
  request.rejectionReason = null;
  await request.save();

  await createNotifications([
    {
      userId: request.customerId,
      title: 'Collection Request Approved',
      message: `Your request ${request.requestNumber} has been approved and assigned to ${operator.name}.`,
      type: 'REQUEST',
      link: `/dashboard/requests/${String(request._id)}`,
    },
    {
      userId: request.operatorId,
      title: 'New Collection Request Assigned',
      message: `You have been assigned to collection request ${request.requestNumber}. Please confirm the pickup schedule.`,
      type: 'REQUEST',
      link: `/operator/requests/${String(request._id)}`,
    },
  ]);

  return getAdminRequestById(String(request._id));
}

export async function reassignAdminRequest(
  requestId: string,
  operatorId: string
) {
  assertObjectId(requestId, 'request ID');

  const [request, newOperator] = await Promise.all([
    CollectionRequestModel.findById(requestId),
    ensureActiveOperator(operatorId),
  ]);

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  if (!PRE_COLLECTION_STATUSES.includes(request.status)) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Operator can only be reassigned before collection starts (current status: ${request.status}).`
    );
  }

  const previousOperatorId = request.operatorId ? String(request.operatorId) : null;
  if (previousOperatorId === operatorId) {
    throw new AppError(
      400,
      'OPERATOR_UNCHANGED',
      'This operator is already assigned to the collection request.'
    );
  }

  request.operatorId = new mongoose.Types.ObjectId(operatorId);
  if (request.status === 'REQUESTED') {
    request.status = 'APPROVED';
  }
  await request.save();

  const notifications: CreateNotificationInput[] = [
    {
      userId: request.customerId,
      title: 'Operator Reassigned',
      message: `Your collection request ${request.requestNumber} has been reassigned to ${newOperator.name}.`,
      type: 'REQUEST',
      link: `/dashboard/requests/${String(request._id)}`,
    },
    {
      userId: request.operatorId,
      title: 'Collection Request Assigned',
      message: `Collection request ${request.requestNumber} has been assigned to you.`,
      type: 'REQUEST',
      link: `/operator/requests/${String(request._id)}`,
    },
  ];

  if (previousOperatorId) {
    notifications.push({
      userId: previousOperatorId,
      title: 'Collection Request Reassigned',
      message: `Collection request ${request.requestNumber} has been reassigned to another operator.`,
      type: 'REQUEST',
      link: '/operator/requests',
    });
  }

  await createNotifications(notifications);

  return getAdminRequestById(String(request._id));
}

export async function rejectAdminRequest(
  requestId: string,
  rejectionReason: string
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findById(requestId);
  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  if (!PRE_COLLECTION_STATUSES.includes(request.status)) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Requests can only be rejected before collection starts (current status: ${request.status}).`
    );
  }

  const previousOperatorId = request.operatorId ? String(request.operatorId) : null;

  request.status = 'REJECTED';
  request.rejectionReason = rejectionReason;
  request.operatorId = null;
  await request.save();

  const notifications: CreateNotificationInput[] = [
    {
      userId: request.customerId,
      title: 'Collection Request Rejected',
      message: `Your collection request ${request.requestNumber} was rejected. Reason: ${rejectionReason}`,
      type: 'REQUEST',
      link: `/dashboard/requests/${String(request._id)}`,
    },
  ];

  if (previousOperatorId) {
    notifications.push({
      userId: previousOperatorId,
      title: 'Assigned Request Rejected',
      message: `Collection request ${request.requestNumber} was rejected by an administrator.`,
      type: 'REQUEST',
      link: '/operator/requests',
    });
  }

  await createNotifications(notifications);

  return getAdminRequestById(String(request._id));
}
