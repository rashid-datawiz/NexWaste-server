import type { RequestStatus } from '../../constants/enums.js';
import {
  CollectionRequestModel,
  PaymentModel,
  UserModel,
} from '../../models/index.js';

export interface UserRoleCountRow {
  _id: string;
  count: number;
}

export interface RequestStatusCountRow {
  _id: RequestStatus;
  count: number;
}

export interface WasteByCategoryRow {
  categoryId: string;
  categoryName: string;
  totalCollectedWeightKg: number;
  recyclableWeightKg: number;
  nonRecyclableWeightKg: number;
  itemCount: number;
}

export interface RecyclingTotalsRow {
  totalActualWeightKg: number;
  recyclableWeightKg: number;
  nonRecyclableWeightKg: number;
}

export interface MonthlyCollectionRow {
  month: string;
  totalRequests: number;
  completedRequests: number;
  collectedWeightKg: number;
  recyclableWeightKg: number;
}

export interface MonthlyRevenueRow {
  month: string;
  revenue: number;
  paymentCount: number;
}

export interface AreaWiseStatsRow {
  areaId: string;
  areaName: string;
  city: string;
  totalRequests: number;
  completedRequests: number;
  totalCollectedWeightKg: number;
}

export interface RecyclingCenterPerformanceRow {
  centerId: string;
  centerName: string;
  address: string;
  processedItems: number;
  recyclableWeightKg: number;
  nonRecyclableWeightKg: number;
  totalProcessedWeightKg: number;
}

export function getUserRoleCounts(): Promise<UserRoleCountRow[]> {
  return UserModel.aggregate<UserRoleCountRow>([
    { $group: { _id: '$role', count: { $sum: 1 } } },
  ]);
}

export function getRequestStatusCounts(): Promise<RequestStatusCountRow[]> {
  return CollectionRequestModel.aggregate<RequestStatusCountRow>([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
}

export function getWasteByCategory(): Promise<WasteByCategoryRow[]> {
  return CollectionRequestModel.aggregate<WasteByCategoryRow>([
    { $unwind: '$items' },
    { $match: { 'items.actualWeightKg': { $ne: null } } },
    {
      $group: {
        _id: '$items.categoryId',
        snapshotName: { $first: '$items.categoryNameSnapshot' },
        totalCollectedWeightKg: {
          $sum: { $ifNull: ['$items.actualWeightKg', 0] },
        },
        recyclableWeightKg: {
          $sum: { $ifNull: ['$items.recyclableWeightKg', 0] },
        },
        nonRecyclableWeightKg: {
          $sum: { $ifNull: ['$items.nonRecyclableWeightKg', 0] },
        },
        itemCount: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: 'wastecategories',
        localField: '_id',
        foreignField: '_id',
        as: 'category',
      },
    },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        categoryId: { $toString: '$_id' },
        categoryName: { $ifNull: ['$category.name', '$snapshotName'] },
        totalCollectedWeightKg: 1,
        recyclableWeightKg: 1,
        nonRecyclableWeightKg: 1,
        itemCount: 1,
      },
    },
    { $sort: { totalCollectedWeightKg: -1 } },
  ]);
}

export async function getRecyclingTotals(): Promise<RecyclingTotalsRow> {
  const rows = await CollectionRequestModel.aggregate<RecyclingTotalsRow>([
    { $unwind: '$items' },
    {
      $group: {
        _id: null,
        totalActualWeightKg: {
          $sum: { $ifNull: ['$items.actualWeightKg', 0] },
        },
        recyclableWeightKg: {
          $sum: { $ifNull: ['$items.recyclableWeightKg', 0] },
        },
        nonRecyclableWeightKg: {
          $sum: { $ifNull: ['$items.nonRecyclableWeightKg', 0] },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);

  return (
    rows[0] ?? {
      totalActualWeightKg: 0,
      recyclableWeightKg: 0,
      nonRecyclableWeightKg: 0,
    }
  );
}

export function getMonthlyCollectionStats(): Promise<MonthlyCollectionRow[]> {
  return CollectionRequestModel.aggregate<MonthlyCollectionRow>([
    {
      $addFields: {
        month: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        collectedWeightKg: {
          $sum: {
            $map: {
              input: '$items',
              as: 'item',
              in: { $ifNull: ['$$item.actualWeightKg', 0] },
            },
          },
        },
        recyclableWeightKg: {
          $sum: {
            $map: {
              input: '$items',
              as: 'item',
              in: { $ifNull: ['$$item.recyclableWeightKg', 0] },
            },
          },
        },
      },
    },
    {
      $group: {
        _id: '$month',
        totalRequests: { $sum: 1 },
        completedRequests: {
          $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] },
        },
        collectedWeightKg: { $sum: '$collectedWeightKg' },
        recyclableWeightKg: { $sum: '$recyclableWeightKg' },
      },
    },
    {
      $project: {
        _id: 0,
        month: '$_id',
        totalRequests: 1,
        completedRequests: 1,
        collectedWeightKg: 1,
        recyclableWeightKg: 1,
      },
    },
    { $sort: { month: 1 } },
  ]);
}

export function getMonthlyRevenue(): Promise<MonthlyRevenueRow[]> {
  return PaymentModel.aggregate<MonthlyRevenueRow>([
    { $match: { status: 'PAID' } },
    {
      $addFields: {
        month: {
          $dateToString: {
            format: '%Y-%m',
            date: { $ifNull: ['$paidAt', '$createdAt'] },
          },
        },
      },
    },
    {
      $group: {
        _id: '$month',
        revenue: { $sum: '$amount' },
        paymentCount: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        month: '$_id',
        revenue: 1,
        paymentCount: 1,
      },
    },
    { $sort: { month: 1 } },
  ]);
}

export function getAreaWiseStats(): Promise<AreaWiseStatsRow[]> {
  return CollectionRequestModel.aggregate<AreaWiseStatsRow>([
    {
      $addFields: {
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
        _id: '$areaId',
        totalRequests: { $sum: 1 },
        completedRequests: {
          $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] },
        },
        totalCollectedWeightKg: { $sum: '$collectedWeightKg' },
      },
    },
    {
      $lookup: {
        from: 'serviceareas',
        localField: '_id',
        foreignField: '_id',
        as: 'area',
      },
    },
    { $unwind: { path: '$area', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        areaId: { $toString: '$_id' },
        areaName: { $ifNull: ['$area.name', 'Unknown Area'] },
        city: { $ifNull: ['$area.city', ''] },
        totalRequests: 1,
        completedRequests: 1,
        totalCollectedWeightKg: 1,
      },
    },
    { $sort: { totalRequests: -1, totalCollectedWeightKg: -1 } },
  ]);
}

export function getRecyclingCenterPerformance(): Promise<
  RecyclingCenterPerformanceRow[]
> {
  return CollectionRequestModel.aggregate<RecyclingCenterPerformanceRow>([
    { $unwind: '$items' },
    {
      $match: {
        'items.recyclingCenterId': { $ne: null },
        'items.processingStatus': 'PROCESSED',
      },
    },
    {
      $group: {
        _id: '$items.recyclingCenterId',
        processedItems: { $sum: 1 },
        recyclableWeightKg: {
          $sum: { $ifNull: ['$items.recyclableWeightKg', 0] },
        },
        nonRecyclableWeightKg: {
          $sum: { $ifNull: ['$items.nonRecyclableWeightKg', 0] },
        },
        totalProcessedWeightKg: {
          $sum: { $ifNull: ['$items.actualWeightKg', 0] },
        },
      },
    },
    {
      $lookup: {
        from: 'recyclingcenters',
        localField: '_id',
        foreignField: '_id',
        as: 'center',
      },
    },
    { $unwind: { path: '$center', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        centerId: { $toString: '$_id' },
        centerName: { $ifNull: ['$center.name', 'Unknown Center'] },
        address: { $ifNull: ['$center.address', ''] },
        processedItems: 1,
        recyclableWeightKg: 1,
        nonRecyclableWeightKg: 1,
        totalProcessedWeightKg: 1,
      },
    },
    { $sort: { recyclableWeightKg: -1 } },
  ]);
}
