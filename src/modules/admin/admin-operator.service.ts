import mongoose from 'mongoose';
import { z } from 'zod';
import { getMongoDb } from '../../config/db.js';
import { getAuth } from '../../lib/auth.js';
import { AppError } from '../../lib/http-error.js';
import { assertObjectId, escapeRegex } from '../../lib/validation.js';
import { CollectionRequestModel, UserModel } from '../../models/index.js';

export const createOperatorSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name is required.').max(100),
    email: z.string().trim().email('Valid email address is required.').toLowerCase(),
    phone: z.string().trim().min(6, 'Phone number is required.').max(30),
    password: z
      .string()
      .min(6, 'Temporary password must be at least 6 characters.')
      .max(128),
    image: z.string().trim().url('Profile image must be a valid URL.').nullable().optional(),
  })
  .strict();

export const updateOperatorSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    image: z.string().trim().url().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export interface OperatorFilter {
  search?: string;
  isActive?: boolean;
}

interface OperatorStatsRow {
  _id: mongoose.Types.ObjectId;
  totalAssigned: number;
  activeAssigned: number;
  completedCount: number;
  totalCollectedWeightKg: number;
}

const EMPTY_STATS = {
  totalAssigned: 0,
  activeAssigned: 0,
  completedCount: 0,
  totalCollectedWeightKg: 0,
};

async function getOperatorStatsMap(operatorIds: mongoose.Types.ObjectId[]) {
  if (operatorIds.length === 0) {
    return new Map<string, typeof EMPTY_STATS>();
  }

  const rows = await CollectionRequestModel.aggregate<OperatorStatsRow>([
    { $match: { operatorId: { $in: operatorIds } } },
    {
      $addFields: {
        requestCollectedWeightKg: {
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
        _id: '$operatorId',
        totalAssigned: { $sum: 1 },
        activeAssigned: {
          $sum: {
            $cond: [
              { $in: ['$status', ['APPROVED', 'SCHEDULED', 'COLLECTED', 'AWAITING_PAYMENT', 'PAID']] },
              1,
              0,
            ],
          },
        },
        completedCount: {
          $sum: {
            $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0],
          },
        },
        totalCollectedWeightKg: { $sum: '$requestCollectedWeightKg' },
      },
    },
  ]);

  const map = new Map<string, typeof EMPTY_STATS>();
  for (const row of rows) {
    map.set(String(row._id), {
      totalAssigned: row.totalAssigned,
      activeAssigned: row.activeAssigned,
      completedCount: row.completedCount,
      totalCollectedWeightKg: Math.round(row.totalCollectedWeightKg * 100) / 100,
    });
  }
  return map;
}

export async function listOperators(filter: OperatorFilter = {}) {
  const query: Record<string, unknown> = { role: 'OPERATOR' };
  if (filter.isActive !== undefined) {
    query.isActive = filter.isActive;
  }
  if (filter.search) {
    const regex = new RegExp(escapeRegex(filter.search), 'i');
    query.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const operators = await UserModel.find(query)
    .select('name email phone image role isActive createdAt updatedAt')
    .sort({ createdAt: -1 })
    .lean();

  const statsMap = await getOperatorStatsMap(
    operators.map((op) => op._id as mongoose.Types.ObjectId)
  );

  return operators.map((op) => ({
    ...op,
    stats: statsMap.get(String(op._id)) ?? { ...EMPTY_STATS },
  }));
}

export async function getOperatorDetails(id: string) {
  assertObjectId(id, 'operator ID');

  const operator = await UserModel.findOne({ _id: id, role: 'OPERATOR' })
    .select('name email phone image role isActive createdAt updatedAt')
    .lean();

  if (!operator) {
    throw new AppError(404, 'NOT_FOUND', 'Operator account not found.');
  }

  const [statsMap, assignedRequests] = await Promise.all([
    getOperatorStatsMap([operator._id as mongoose.Types.ObjectId]),
    CollectionRequestModel.find({ operatorId: operator._id })
      .populate('customerId', 'name email phone')
      .populate('areaId', 'name city')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  return {
    ...operator,
    stats: statsMap.get(String(operator._id)) ?? { ...EMPTY_STATS },
    assignedRequests,
  };
}

export async function createOperator(
  input: z.infer<typeof createOperatorSchema>
) {
  const existing = await UserModel.findOne({ email: input.email }).lean();
  if (existing) {
    throw new AppError(
      409,
      'DUPLICATE_EMAIL',
      'An account with this email address already exists.'
    );
  }

  const auth = getAuth();
  await auth.api.signUpEmail({
    body: {
      name: input.name,
      email: input.email,
      password: input.password,
      phone: input.phone,
      ...(input.image ? { image: input.image } : {}),
    },
  });

  // Public Better Auth hook enforces CUSTOMER; elevate to OPERATOR server-side only.
  const operator = await UserModel.findOneAndUpdate(
    { email: input.email },
    {
      $set: {
        role: 'OPERATOR',
        phone: input.phone,
        isActive: true,
        emailVerified: true,
        ...(input.image !== undefined ? { image: input.image } : {}),
      },
    },
    { new: true }
  )
    .select('name email phone image role isActive createdAt updatedAt')
    .lean();

  if (!operator) {
    throw new AppError(500, 'OPERATOR_CREATE_FAILED', 'Failed to finalize operator account.');
  }

  return {
    ...operator,
    stats: { ...EMPTY_STATS },
  };
}

export async function updateOperator(
  id: string,
  input: z.infer<typeof updateOperatorSchema>
) {
  assertObjectId(id, 'operator ID');

  const updated = await UserModel.findOneAndUpdate(
    { _id: id, role: 'OPERATOR' },
    { $set: input },
    { new: true, runValidators: true }
  )
    .select('name email phone image role isActive createdAt updatedAt')
    .lean();

  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Operator account not found.');
  }

  if (input.isActive === false) {
    const db = getMongoDb();
    await db.collection('session').deleteMany({
      userId: { $in: [updated._id, String(updated._id)] },
    });
  }

  const statsMap = await getOperatorStatsMap([
    updated._id as mongoose.Types.ObjectId,
  ]);

  return {
    ...updated,
    stats: statsMap.get(String(updated._id)) ?? { ...EMPTY_STATS },
  };
}

export async function deleteOrDeactivateOperator(id: string) {
  assertObjectId(id, 'operator ID');

  const operator = await UserModel.findOne({ _id: id, role: 'OPERATOR' });
  if (!operator) {
    throw new AppError(404, 'NOT_FOUND', 'Operator account not found.');
  }

  const isReferenced = await CollectionRequestModel.exists({
    operatorId: operator._id,
  });

  const db = getMongoDb();
  const userIdFilter = { userId: { $in: [operator._id, String(operator._id)] } };

  if (isReferenced) {
    operator.isActive = false;
    await operator.save();
    await db.collection('session').deleteMany(userIdFilter);

    return {
      action: 'DEACTIVATED' as const,
      message:
        'Operator has existing collection records and was deactivated instead.',
      data: {
        _id: operator._id,
        name: operator.name,
        email: operator.email,
        phone: operator.phone,
        role: operator.role,
        isActive: operator.isActive,
      },
    };
  }

  await Promise.all([
    operator.deleteOne(),
    db.collection('session').deleteMany(userIdFilter),
    db.collection('account').deleteMany(userIdFilter),
  ]);

  return {
    action: 'DELETED' as const,
    message: 'Unused operator account permanently deleted.',
    data: {
      _id: operator._id,
      name: operator.name,
      email: operator.email,
      phone: operator.phone,
      role: operator.role,
      isActive: operator.isActive,
    },
  };
}
