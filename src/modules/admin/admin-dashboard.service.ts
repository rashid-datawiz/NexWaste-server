import {
  REQUEST_STATUSES,
  type RequestStatus,
} from '../../constants/enums.js';
import {
  getAreaWiseStats,
  getMonthlyCollectionStats,
  getMonthlyRevenue,
  getRecyclingCenterPerformance,
  getRecyclingTotals,
  getRequestStatusCounts,
  getUserRoleCounts,
  getWasteByCategory,
} from './admin-dashboard.repository.js';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function getAdminDashboardSummary() {
  const [
    userRoleRows,
    statusRows,
    wasteByCategoryRows,
    recyclingTotals,
    monthlyCollectionRows,
    monthlyRevenueRows,
    areaWiseRows,
    recyclingCenterRows,
  ] = await Promise.all([
    getUserRoleCounts(),
    getRequestStatusCounts(),
    getWasteByCategory(),
    getRecyclingTotals(),
    getMonthlyCollectionStats(),
    getMonthlyRevenue(),
    getAreaWiseStats(),
    getRecyclingCenterPerformance(),
  ]);

  const roleCounts = new Map(userRoleRows.map((row) => [row._id, row.count]));

  const statusMap = Object.fromEntries(
    REQUEST_STATUSES.map((status) => [status, 0])
  ) as Record<RequestStatus, number>;

  let totalCollectionRequests = 0;
  for (const row of statusRows) {
    if (row._id in statusMap) {
      statusMap[row._id] = row.count;
      totalCollectionRequests += row.count;
    }
  }

  const totalRevenue = round2(
    monthlyRevenueRows.reduce((sum, row) => sum + row.revenue, 0)
  );

  const recyclableWeightKg = round2(recyclingTotals.recyclableWeightKg);
  const nonRecyclableWeightKg = round2(recyclingTotals.nonRecyclableWeightKg);
  const totalProcessedWeightKg = round2(
    recyclableWeightKg + nonRecyclableWeightKg
  );
  const recyclingRatePercent =
    totalProcessedWeightKg > 0
      ? Math.round((recyclableWeightKg / totalProcessedWeightKg) * 1000) / 10
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalCustomers: roleCounts.get('CUSTOMER') ?? 0,
      totalOperators: roleCounts.get('OPERATOR') ?? 0,
      totalCollectionRequests,
      pendingRequests: statusMap.REQUESTED,
      scheduledPickups: statusMap.SCHEDULED,
      completedRequests: statusMap.COMPLETED,
      totalWasteCollectedKg: round2(recyclingTotals.totalActualWeightKg),
      totalRecycledWasteKg: recyclableWeightKg,
      totalRevenue,
    },
    analytics: {
      wasteByCategory: wasteByCategoryRows.map((row) => ({
        ...row,
        totalCollectedWeightKg: round2(row.totalCollectedWeightKg),
        recyclableWeightKg: round2(row.recyclableWeightKg),
        nonRecyclableWeightKg: round2(row.nonRecyclableWeightKg),
      })),
      recycledVsNonRecyclable: {
        recyclableWeightKg,
        nonRecyclableWeightKg,
        totalProcessedWeightKg,
        recyclingRatePercent,
      },
      monthlyCollectionStats: monthlyCollectionRows.map((row) => ({
        ...row,
        collectedWeightKg: round2(row.collectedWeightKg),
        recyclableWeightKg: round2(row.recyclableWeightKg),
      })),
      monthlyRevenue: monthlyRevenueRows.map((row) => ({
        ...row,
        revenue: round2(row.revenue),
      })),
      areaWiseStats: areaWiseRows.map((row) => ({
        ...row,
        totalCollectedWeightKg: round2(row.totalCollectedWeightKg),
      })),
      recyclingCenterPerformance: recyclingCenterRows.map((row) => ({
        ...row,
        recyclableWeightKg: round2(row.recyclableWeightKg),
        nonRecyclableWeightKg: round2(row.nonRecyclableWeightKg),
        totalProcessedWeightKg: round2(row.totalProcessedWeightKg),
      })),
      requestStatusDistribution: REQUEST_STATUSES.map((status) => ({
        status,
        count: statusMap[status],
      })),
    },
  };
}
