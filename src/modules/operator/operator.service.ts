import mongoose from 'mongoose';
import { z } from 'zod';
import {
  REQUEST_STATUSES,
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
  RecyclingCenterModel,
  UserModel,
} from '../../models/index.js';
import {
  createNotification,
  createNotifications,
} from '../notification/notification.service.js';

const OPERATOR_SORT_FIELDS = [
  'createdAt',
  'preferredDate',
  'scheduledDate',
  'status',
] as const;

type OperatorSortField = (typeof OPERATOR_SORT_FIELDS)[number];

export interface OperatorRequestListQuery {
  search?: string;
  status?: RequestStatus;
  sortBy?: OperatorSortField;
  sortOrder?: 'asc' | 'desc';
  pagination: PaginationParams;
}

export const schedulePickupSchema = z
  .object({
    scheduledDate: z.coerce.date(),
    scheduledTimeSlot: z
      .string()
      .trim()
      .min(3, 'Scheduled time slot is required.')
      .max(80),
  })
  .strict();

export const recordCollectionSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            itemId: z
              .string()
              .trim()
              .refine((v) => mongoose.Types.ObjectId.isValid(v), 'Invalid itemId.')
              .optional(),
            categoryId: z
              .string()
              .trim()
              .refine(
                (v) => mongoose.Types.ObjectId.isValid(v),
                'Invalid categoryId.'
              )
              .optional(),
            actualWeightKg: z.coerce
              .number()
              .min(0.1, 'Actual collected weight must be at least 0.1 kg.')
              .max(10000, 'Actual collected weight cannot exceed 10,000 kg.'),
          })
          .strict()
          .refine((item) => Boolean(item.itemId || item.categoryId), {
            message: 'Each item must specify itemId or categoryId.',
          })
      )
      .min(1, 'Provide actual weight for each waste category.'),
    collectionProofImage: z
      .string()
      .trim()
      .url('Collection proof image must be a valid URL.')
      .nullable()
      .optional(),
    collectionNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

const recyclingItemSchema = z
  .object({
    itemId: z
      .string()
      .trim()
      .refine((v) => mongoose.Types.ObjectId.isValid(v), 'Invalid itemId.')
      .optional(),
    categoryId: z
      .string()
      .trim()
      .refine((v) => mongoose.Types.ObjectId.isValid(v), 'Invalid categoryId.')
      .optional(),
    recyclableWeightKg: z.coerce
      .number()
      .min(0, 'Recyclable weight must be 0 or greater.'),
    nonRecyclableWeightKg: z.coerce
      .number()
      .min(0, 'Non-recyclable weight must be 0 or greater.'),
    recyclingCenterId: z
      .string()
      .trim()
      .refine(
        (v) => mongoose.Types.ObjectId.isValid(v),
        'Invalid recyclingCenterId.'
      )
      .nullable()
      .optional(),
    processingNotes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((item) => Boolean(item.itemId || item.categoryId), {
    message: 'Each recycling entry must specify itemId or categoryId.',
  });

export const recordRecyclingSchema = z
  .object({
    items: z
      .array(recyclingItemSchema)
      .min(1, 'Provide at least one waste item recycling record.'),
  })
  .strict();

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseOperatorSortField(value: unknown): OperatorSortField {
  if (
    typeof value === 'string' &&
    (OPERATOR_SORT_FIELDS as readonly string[]).includes(value)
  ) {
    return value as OperatorSortField;
  }
  return 'createdAt';
}

export function parseOperatorStatusFilter(
  value: unknown
): RequestStatus | undefined {
  if (value === undefined || value === '') return undefined;
  if (
    typeof value === 'string' &&
    (REQUEST_STATUSES as readonly string[]).includes(value)
  ) {
    return value as RequestStatus;
  }
  throw new AppError(
    400,
    'VALIDATION_ERROR',
    `Invalid request status: ${String(value)}.`
  );
}

export async function getOperatorDashboard(operatorId: string) {
  const operatorObjectId = new mongoose.Types.ObjectId(operatorId);

  const [statusRows, categoryRows, monthlyRows, recentRequests] =
    await Promise.all([
      CollectionRequestModel.aggregate<{ _id: RequestStatus; count: number }>([
        { $match: { operatorId: operatorObjectId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      CollectionRequestModel.aggregate<{
        _id: string;
        categoryName: string;
        totalActualWeightKg: number;
        totalRecyclableWeightKg: number;
        totalNonRecyclableWeightKg: number;
        itemCount: number;
      }>([
        { $match: { operatorId: operatorObjectId } },
        { $unwind: '$items' },
        { $match: { 'items.actualWeightKg': { $ne: null } } },
        {
          $group: {
            _id: '$items.categoryId',
            categoryName: { $first: '$items.categoryNameSnapshot' },
            totalActualWeightKg: {
              $sum: { $ifNull: ['$items.actualWeightKg', 0] },
            },
            totalRecyclableWeightKg: {
              $sum: { $ifNull: ['$items.recyclableWeightKg', 0] },
            },
            totalNonRecyclableWeightKg: {
              $sum: { $ifNull: ['$items.nonRecyclableWeightKg', 0] },
            },
            itemCount: { $sum: 1 },
          },
        },
        { $sort: { totalActualWeightKg: -1 } },
      ]),
      CollectionRequestModel.aggregate<{
        _id: string;
        requests: number;
        collectedWeightKg: number;
      }>([
        {
          $match: {
            operatorId: operatorObjectId,
            collectedAt: { $ne: null },
          },
        },
        {
          $addFields: {
            month: {
              $dateToString: { format: '%Y-%m', date: '$collectedAt' },
            },
            collectedWeightKg: {
              $sum: {
                $map: {
                  input: '$items',
                  as: 'item',
                  in: { $ifNull: ['$$item.actualWeightKg', 0] },
                },
              },
            },
          },
        },
        {
          $group: {
            _id: '$month',
            requests: { $sum: 1 },
            collectedWeightKg: { $sum: '$collectedWeightKg' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      CollectionRequestModel.find({ operatorId: operatorObjectId })
        .populate('customerId', 'name phone')
        .populate('areaId', 'name city')
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean(),
    ]);

  const byStatus = Object.fromEntries(
    REQUEST_STATUSES.map((status) => [status, 0])
  ) as Record<RequestStatus, number>;

  let totalAssignedRequests = 0;
  for (const row of statusRows) {
    if (row._id in byStatus) {
      byStatus[row._id] = row.count;
      totalAssignedRequests += row.count;
    }
  }

  const totalCollectedWeightKg = round2(
    categoryRows.reduce((sum, row) => sum + row.totalActualWeightKg, 0)
  );

  return {
    summary: {
      totalAssignedRequests,
      newAssignedRequests: byStatus.APPROVED,
      scheduledPickups: byStatus.SCHEDULED,
      collectedRequests:
        byStatus.COLLECTED + byStatus.AWAITING_PAYMENT + byStatus.PAID,
      completedRequests: byStatus.COMPLETED,
      totalCollectedWeightKg,
    },
    charts: {
      collectionStats: monthlyRows.map((row) => ({
        month: row._id,
        requests: row.requests,
        collectedWeightKg: round2(row.collectedWeightKg),
      })),
      wasteCategoryDistribution: categoryRows.map((row) => ({
        categoryId: String(row._id),
        categoryName: row.categoryName,
        totalActualWeightKg: round2(row.totalActualWeightKg),
        totalRecyclableWeightKg: round2(row.totalRecyclableWeightKg),
        totalNonRecyclableWeightKg: round2(row.totalNonRecyclableWeightKg),
        itemCount: row.itemCount,
      })),
      statusDistribution: REQUEST_STATUSES.map((status) => ({
        status,
        count: byStatus[status],
      })),
    },
    recentRequests,
  };
}

export async function listOperatorRequests(
  operatorId: string,
  params: OperatorRequestListQuery
) {
  const filter: Record<string, unknown> = {
    operatorId: new mongoose.Types.ObjectId(operatorId),
  };

  if (params.status) {
    filter.status = params.status;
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

export async function getOperatorRequestById(
  operatorId: string,
  requestId: string
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    operatorId: new mongoose.Types.ObjectId(operatorId),
  })
    .populate('customerId', 'name email phone image')
    .populate('areaId', 'name city description')
    .populate('items.categoryId', 'name slug image pricePerKg isActive')
    .populate('items.recyclingCenterId', 'name address isActive')
    .lean();

  if (!request) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Assigned collection request not found.'
    );
  }

  return request;
}

export async function scheduleOperatorPickup(
  operatorId: string,
  requestId: string,
  input: z.infer<typeof schedulePickupSchema>
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    operatorId: new mongoose.Types.ObjectId(operatorId),
  });

  if (!request) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Assigned collection request not found.'
    );
  }

  if (request.status !== 'APPROVED' && request.status !== 'SCHEDULED') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Pickup schedule can only be confirmed when status is APPROVED or SCHEDULED (current status: ${request.status}).`
    );
  }

  request.scheduledDate = input.scheduledDate;
  request.scheduledTimeSlot = input.scheduledTimeSlot;
  request.status = 'SCHEDULED';
  await request.save();

  await createNotification({
    userId: request.customerId,
    title: 'Pickup Scheduled',
    message: `Your pickup for ${request.requestNumber} is scheduled for ${input.scheduledDate.toISOString().slice(0, 10)} (${input.scheduledTimeSlot}).`,
    type: 'REQUEST',
    link: `/dashboard/requests/${String(request._id)}`,
  });

  return getOperatorRequestById(operatorId, String(request._id));
}

export async function recordOperatorCollection(
  operatorId: string,
  requestId: string,
  input: z.infer<typeof recordCollectionSchema>
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    operatorId: new mongoose.Types.ObjectId(operatorId),
  });

  if (!request) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Assigned collection request not found.'
    );
  }

  if (request.status !== 'SCHEDULED') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Waste collection can only be recorded when status is SCHEDULED (current status: ${request.status}).`
    );
  }

  const matchedItemIds = new Set<string>();

  for (const submitted of input.items) {
    const targetItem = request.items.find(
      (item) =>
        (submitted.itemId && String(item._id) === submitted.itemId) ||
        (submitted.categoryId &&
          String(item.categoryId) === submitted.categoryId)
    );

    if (!targetItem) {
      throw new AppError(
        400,
        'ITEM_NOT_FOUND',
        'One or more submitted items do not belong to this collection request.'
      );
    }

    targetItem.actualWeightKg = submitted.actualWeightKg;
    matchedItemIds.add(String(targetItem._id));
  }

  if (matchedItemIds.size !== request.items.length) {
    throw new AppError(
      400,
      'INCOMPLETE_WEIGHTS',
      'Actual collected weight must be recorded for every waste category in the request.'
    );
  }

  // Backend strictly calculates finalFee using saved unitPriceSnapshot (Section 4.3).
  const finalFee = round2(
    request.items.reduce(
      (sum, item) => sum + (item.actualWeightKg ?? 0) * item.unitPriceSnapshot,
      0
    )
  );

  request.collectedAt = new Date();
  if (input.collectionProofImage !== undefined) {
    request.collectionProofImage = input.collectionProofImage;
  }
  if (input.collectionNotes !== undefined) {
    request.collectionNotes = input.collectionNotes;
  }
  request.finalFee = finalFee;
  request.status = 'AWAITING_PAYMENT';
  await request.save();

  await createNotification({
    userId: request.customerId,
    title: 'Waste Collected — Payment Ready',
    message: `Your waste for ${request.requestNumber} has been collected. Final collection fee is $${finalFee.toFixed(2)}. Please complete payment.`,
    type: 'PAYMENT',
    link: `/dashboard/requests/${String(request._id)}`,
  });

  return getOperatorRequestById(operatorId, String(request._id));
}

export async function recordOperatorRecycling(
  operatorId: string,
  requestId: string,
  input: z.infer<typeof recordRecyclingSchema>
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    operatorId: new mongoose.Types.ObjectId(operatorId),
  });

  if (!request) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Assigned collection request not found.'
    );
  }

  // Section 4.5: Recycling allowed ONLY when status === 'PAID'
  if (request.status !== 'PAID') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Recycling records can only be saved after payment is verified (current status: ${request.status}).`
    );
  }

  // Validate any specified recycling center IDs are active in MongoDB.
  const centerIds = Array.from(
    new Set(
      input.items
        .map((entry) => entry.recyclingCenterId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );

  if (centerIds.length > 0) {
    const activeCenters = await RecyclingCenterModel.find({
      _id: { $in: centerIds },
      isActive: true,
    })
      .select('_id')
      .lean();

    if (activeCenters.length !== centerIds.length) {
      throw new AppError(
        400,
        'INVALID_RECYCLING_CENTER',
        'One or more selected recycling centers are invalid or inactive.'
      );
    }
  }

  for (const entry of input.items) {
    const targetItem = request.items.find(
      (item) =>
        (entry.itemId && String(item._id) === entry.itemId) ||
        (entry.categoryId && String(item.categoryId) === entry.categoryId)
    );

    if (!targetItem) {
      throw new AppError(
        400,
        'ITEM_NOT_FOUND',
        'One or more submitted items do not belong to this collection request.'
      );
    }

    if (targetItem.actualWeightKg === null) {
      throw new AppError(
        409,
        'MISSING_ACTUAL_WEIGHT',
        `Item "${targetItem.categoryNameSnapshot}" does not have an actual collected weight recorded.`
      );
    }

    // Challenge 4 / Section 4.5: Exact weight conservation check
    const weightDelta = Math.abs(
      entry.recyclableWeightKg +
        entry.nonRecyclableWeightKg -
        targetItem.actualWeightKg
    );
    if (weightDelta >= 0.001) {
      throw new AppError(
        400,
        'WEIGHT_MISMATCH',
        `For "${targetItem.categoryNameSnapshot}", recyclable (${entry.recyclableWeightKg} kg) + non-recyclable (${entry.nonRecyclableWeightKg} kg) must equal actual collected weight (${targetItem.actualWeightKg} kg).`
      );
    }

    targetItem.recyclableWeightKg = entry.recyclableWeightKg;
    targetItem.nonRecyclableWeightKg = entry.nonRecyclableWeightKg;
    targetItem.recyclingCenterId = entry.recyclingCenterId
      ? new mongoose.Types.ObjectId(entry.recyclingCenterId)
      : null;
    if (entry.processingNotes !== undefined) {
      targetItem.processingNotes = entry.processingNotes;
    }
    targetItem.processingStatus = 'PROCESSED';
  }

  await request.save();

  return getOperatorRequestById(operatorId, String(request._id));
}

export async function completeOperatorRequest(
  operatorId: string,
  requestId: string
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    operatorId: new mongoose.Types.ObjectId(operatorId),
  });

  if (!request) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Assigned collection request not found.'
    );
  }

  if (request.status !== 'PAID') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Only PAID requests can be marked COMPLETED (current status: ${request.status}).`
    );
  }

  const pendingItems = request.items.filter(
    (item) => item.processingStatus !== 'PROCESSED'
  );
  if (pendingItems.length > 0) {
    const names = pendingItems
      .map((item) => item.categoryNameSnapshot)
      .join(', ');
    throw new AppError(
      409,
      'ITEMS_NOT_PROCESSED',
      `All waste categories must be processed before completing the request. Pending: ${names}.`
    );
  }

  request.status = 'COMPLETED';
  await request.save();

  const activeAdmins = await UserModel.find({ role: 'ADMIN', isActive: true })
    .select('_id')
    .lean();

  await createNotifications([
    {
      userId: request.customerId,
      title: 'Recycling Completed',
      message: `All waste from request ${request.requestNumber} has been sorted and processed. View your recycling summary now.`,
      type: 'RECYCLING',
      link: `/dashboard/requests/${String(request._id)}`,
    },
    ...activeAdmins.map((admin) => ({
      userId: admin._id,
      title: 'Collection Request Completed',
      message: `Request ${request.requestNumber} has completed recycling and processing.`,
      type: 'RECYCLING' as const,
      link: '/admin/requests',
    })),
  ]);

  return getOperatorRequestById(operatorId, String(request._id));
}
