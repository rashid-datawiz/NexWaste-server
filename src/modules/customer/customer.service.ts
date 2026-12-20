import mongoose from 'mongoose';
import { z } from 'zod';
import {
  CANCELLABLE_REQUEST_STATUSES,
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
  PaymentModel,
  ServiceAreaModel,
  UserModel,
  WasteCategoryModel,
} from '../../models/index.js';
import {
  createNotifications,
  type CreateNotificationInput,
} from '../notification/notification.service.js';

const CUSTOMER_SORT_FIELDS = [
  'createdAt',
  'preferredDate',
  'estimatedFee',
  'finalFee',
  'status',
] as const;

type CustomerSortField = (typeof CUSTOMER_SORT_FIELDS)[number];

export const createCollectionRequestSchema = z
  .object({
    areaId: z
      .string()
      .trim()
      .refine((v) => mongoose.Types.ObjectId.isValid(v), 'Valid service area ID is required.'),
    pickupAddress: z
      .string()
      .trim()
      .min(5, 'Pickup address must be at least 5 characters.')
      .max(300),
    preferredDate: z.coerce.date(),
    preferredTimeSlot: z
      .string()
      .trim()
      .min(3, 'Preferred time slot is required.')
      .max(80),
    instructions: z.string().trim().max(500).optional().default(''),
    items: z
      .array(
        z
          .object({
            categoryId: z
              .string()
              .trim()
              .refine(
                (v) => mongoose.Types.ObjectId.isValid(v),
                'Valid waste category ID is required.'
              ),
            estimatedWeightKg: z.coerce
              .number()
              .min(0.1, 'Estimated weight must be at least 0.1 kg.')
              .max(10000, 'Estimated weight cannot exceed 10,000 kg per item.'),
            description: z.string().trim().max(500).optional().default(''),
            wasteImage: z
              .string()
              .trim()
              .url('Waste image must be a valid URL.')
              .nullable()
              .optional()
              .default(null),
          })
          .strict()
      )
      .min(1, 'Select at least one waste category.'),
  })
  .strict();

export type CreateCollectionRequestInput = z.infer<
  typeof createCollectionRequestSchema
>;

export interface CustomerRequestListQuery {
  search?: string;
  status?: RequestStatus;
  sortBy?: CustomerSortField;
  sortOrder?: 'asc' | 'desc';
  pagination: PaginationParams;
}

function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function parseCustomerSortField(value: unknown): CustomerSortField {
  if (
    typeof value === 'string' &&
    (CUSTOMER_SORT_FIELDS as readonly string[]).includes(value)
  ) {
    return value as CustomerSortField;
  }
  return 'createdAt';
}

export function parseCustomerStatusFilter(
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

async function generateNextRequestNumber(attemptOffset = 0): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `SW-${year}-`;

  const latest = await CollectionRequestModel.findOne({
    requestNumber: new RegExp(`^${escapeRegex(prefix)}\\d+$`),
  })
    .sort({ requestNumber: -1 })
    .select('requestNumber')
    .lean();

  let nextSeq = 1;
  if (latest?.requestNumber) {
    const suffix = latest.requestNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }

  return `${prefix}${String(nextSeq + attemptOffset).padStart(4, '0')}`;
}

export async function getCustomerDashboard(customerId: string) {
  const customerObjectId = new mongoose.Types.ObjectId(customerId);

  const [statusRows, wasteRows, revenueRows, recentRequests] = await Promise.all([
    CollectionRequestModel.aggregate<{ _id: RequestStatus; count: number }>([
      { $match: { customerId: customerObjectId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    CollectionRequestModel.aggregate<{ totalWasteCollectedKg: number }>([
      { $match: { customerId: customerObjectId } },
      { $unwind: '$items' },
      {
        $group: {
          _id: null,
          totalWasteCollectedKg: {
            $sum: { $ifNull: ['$items.actualWeightKg', 0] },
          },
        },
      },
    ]),
    PaymentModel.aggregate<{ totalAmountPaid: number }>([
      { $match: { customerId: customerObjectId, status: 'PAID' } },
      {
        $group: {
          _id: null,
          totalAmountPaid: { $sum: '$amount' },
        },
      },
    ]),
    CollectionRequestModel.find({ customerId: customerObjectId })
      .populate('areaId', 'name city')
      .populate('operatorId', 'name phone')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const statusOverview = Object.fromEntries(
    REQUEST_STATUSES.map((status) => [status, 0])
  ) as Record<RequestStatus, number>;

  let totalRequests = 0;
  for (const row of statusRows) {
    if (row._id in statusOverview) {
      statusOverview[row._id] = row.count;
      totalRequests += row.count;
    }
  }

  return {
    summary: {
      totalRequests,
      pendingRequests: statusOverview.REQUESTED,
      scheduledPickups: statusOverview.SCHEDULED,
      completedCollections: statusOverview.COMPLETED,
      totalWasteCollectedKg: roundCurrency(
        wasteRows[0]?.totalWasteCollectedKg ?? 0
      ),
      totalAmountPaid: roundCurrency(revenueRows[0]?.totalAmountPaid ?? 0),
    },
    statusOverview,
    recentRequests,
  };
}

export async function createCustomerRequest(
  customerId: string,
  customerName: string,
  input: CreateCollectionRequestInput
) {
  // Reject duplicate categories inside the same request so each category is tracked cleanly once.
  const uniqueCategoryIds = Array.from(
    new Set(input.items.map((item) => item.categoryId))
  );
  if (uniqueCategoryIds.length !== input.items.length) {
    throw new AppError(
      400,
      'DUPLICATE_CATEGORY',
      'Each waste category may only be included once per collection request.'
    );
  }

  const [area, categories] = await Promise.all([
    ServiceAreaModel.findOne({ _id: input.areaId, isActive: true }).lean(),
    WasteCategoryModel.find({
      _id: { $in: uniqueCategoryIds },
      isActive: true,
    }).lean(),
  ]);

  if (!area) {
    throw new AppError(
      400,
      'INVALID_SERVICE_AREA',
      'Selected service area was not found or is currently inactive.'
    );
  }

  const categoryMap = new Map(categories.map((cat) => [String(cat._id), cat]));
  if (categoryMap.size !== uniqueCategoryIds.length) {
    throw new AppError(
      400,
      'INVALID_WASTE_CATEGORY',
      'One or more selected waste categories are invalid or inactive.'
    );
  }

  // Snapshot category name & pricePerKg strictly on the backend.
  const snapshotItems = input.items.map((item) => {
    const category = categoryMap.get(item.categoryId)!;
    return {
      categoryId: category._id,
      categoryNameSnapshot: category.name,
      unitPriceSnapshot: category.pricePerKg,
      estimatedWeightKg: item.estimatedWeightKg,
      actualWeightKg: null,
      description: item.description,
      wasteImage: item.wasteImage,
      recyclableWeightKg: null,
      nonRecyclableWeightKg: null,
      recyclingCenterId: null,
      processingNotes: '',
      processingStatus: 'PENDING' as const,
    };
  });

  const estimatedFee = roundCurrency(
    snapshotItems.reduce(
      (sum, item) => sum + item.estimatedWeightKg * item.unitPriceSnapshot,
      0
    )
  );

  let created = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const requestNumber = await generateNextRequestNumber(attempt);
    try {
      created = await CollectionRequestModel.create({
        requestNumber,
        customerId: new mongoose.Types.ObjectId(customerId),
        operatorId: null,
        areaId: area._id,
        items: snapshotItems,
        pickupAddress: input.pickupAddress,
        preferredDate: input.preferredDate,
        preferredTimeSlot: input.preferredTimeSlot,
        instructions: input.instructions,
        estimatedFee,
        finalFee: null,
        status: 'REQUESTED',
        paymentStatus: 'UNPAID',
        rejectionReason: null,
      });
      break;
    } catch (error) {
      const isDuplicateRequestNumber =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 11000;
      if (!isDuplicateRequestNumber || attempt === 4) {
        throw error;
      }
    }
  }

  if (!created) {
    throw new AppError(
      500,
      'REQUEST_CREATE_FAILED',
      'Unable to create collection request.'
    );
  }

  // Notify all active Admins about the new collection request.
  const activeAdmins = await UserModel.find({
    role: 'ADMIN',
    isActive: true,
  })
    .select('_id')
    .lean();

  if (activeAdmins.length > 0) {
    await createNotifications(
      activeAdmins.map((admin) => ({
        userId: admin._id,
        title: 'New Collection Request',
        message: `${customerName} submitted collection request ${created.requestNumber} (${area.name}, ${area.city}).`,
        type: 'REQUEST',
        link: '/admin/requests',
      }))
    );
  }

  return getCustomerRequestById(customerId, String(created._id));
}

export async function listCustomerRequests(
  customerId: string,
  params: CustomerRequestListQuery
) {
  const filter: Record<string, unknown> = {
    customerId: new mongoose.Types.ObjectId(customerId),
  };

  if (params.status) {
    filter.status = params.status;
  }

  if (params.search) {
    filter.requestNumber = new RegExp(escapeRegex(params.search), 'i');
  }

  const sortDirection = params.sortOrder === 'asc' ? 1 : -1;
  const sortField = params.sortBy ?? 'createdAt';

  const [requests, total] = await Promise.all([
    CollectionRequestModel.find(filter)
      .populate('areaId', 'name city')
      .populate('operatorId', 'name email phone image')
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

export async function getCustomerRequestById(
  customerId: string,
  requestId: string
) {
  assertObjectId(requestId, 'request ID');

  const [request, payments] = await Promise.all([
    CollectionRequestModel.findOne({
      _id: requestId,
      customerId: new mongoose.Types.ObjectId(customerId),
    })
      .populate('areaId', 'name city description')
      .populate('operatorId', 'name email phone image')
      .populate('items.categoryId', 'name slug image pricePerKg isActive')
      .populate('items.recyclingCenterId', 'name address isActive')
      .lean(),
    PaymentModel.find({
      requestId,
      customerId: new mongoose.Types.ObjectId(customerId),
    })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  return {
    ...request,
    payments,
  };
}

export async function cancelCustomerRequest(
  customerId: string,
  customerName: string,
  requestId: string
) {
  assertObjectId(requestId, 'request ID');

  const request = await CollectionRequestModel.findOne({
    _id: requestId,
    customerId: new mongoose.Types.ObjectId(customerId),
  });

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Collection request not found.');
  }

  if (!CANCELLABLE_REQUEST_STATUSES.includes(request.status)) {
    throw new AppError(
      409,
      'CANNOT_CANCEL_REQUEST',
      `Requests can only be cancelled while status is REQUESTED, APPROVED, or SCHEDULED (current status: ${request.status}).`
    );
  }

  const assignedOperatorId = request.operatorId
    ? String(request.operatorId)
    : null;

  request.status = 'CANCELLED';
  await request.save();

  const activeAdmins = await UserModel.find({ role: 'ADMIN', isActive: true })
    .select('_id')
    .lean();

  const notifications: CreateNotificationInput[] = activeAdmins.map((admin) => ({
    userId: admin._id,
    title: 'Collection Request Cancelled',
    message: `${customerName} cancelled collection request ${request.requestNumber}.`,
    type: 'REQUEST',
    link: '/admin/requests',
  }));

  if (assignedOperatorId) {
    notifications.push({
      userId: assignedOperatorId,
      title: 'Assigned Pickup Cancelled',
      message: `Customer cancelled collection request ${request.requestNumber}.`,
      type: 'REQUEST',
      link: '/operator/requests',
    });
  }

  await createNotifications(notifications);

  return getCustomerRequestById(customerId, String(request._id));
}

export async function listCustomerPayments(
  customerId: string,
  pagination: PaginationParams
) {
  const filter = { customerId: new mongoose.Types.ObjectId(customerId) };

  const [payments, total] = await Promise.all([
    PaymentModel.find(filter)
      .populate('requestId', 'requestNumber status paymentStatus finalFee pickupAddress')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    PaymentModel.countDocuments(filter),
  ]);

  return {
    payments,
    pagination: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}
