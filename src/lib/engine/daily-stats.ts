import type { TaskStatus } from '@/types/domain';

export interface DailyTaskSummaryInput {
  status: TaskStatus;
  completionPercent: number;
  estimatedMinutes: number;
  actualMinutes: number;
}

export interface DailyStatsResult {
  totalTasks: number;
  doneCount: number;
  partialCount: number;
  skippedCount: number;
  missedCount: number;
  pendingCount: number;
  completionPercent: number;
  totalEstimatedMinutes: number;
  totalActualMinutes: number;
  exceedsWorkloadLimit: boolean;
}

/**
 * Derives daily completion stats and workload totals from task log rows.
 * Intentional `skipped` tasks do not penalize completionPercent.
 */
export function computeDailyStats(
  items: DailyTaskSummaryInput[],
  workloadLimitMinutes = 480,
): DailyStatsResult {
  let doneCount = 0;
  let partialCount = 0;
  let skippedCount = 0;
  let missedCount = 0;
  let pendingCount = 0;
  let totalEstimatedMinutes = 0;
  let totalActualMinutes = 0;
  let earnedFraction = 0;

  for (const item of items) {
    totalActualMinutes += Math.max(0, item.actualMinutes || 0);

    if (item.status !== 'skipped') {
      totalEstimatedMinutes += Math.max(0, item.estimatedMinutes || 0);
    }

    switch (item.status) {
      case 'done':
        doneCount += 1;
        earnedFraction += 1;
        break;
      case 'partial':
        partialCount += 1;
        earnedFraction += Math.min(100, Math.max(0, item.completionPercent)) / 100;
        break;
      case 'skipped':
        skippedCount += 1;
        break;
      case 'missed':
        missedCount += 1;
        break;
      case 'pending':
        pendingCount += 1;
        break;
    }
  }

  const actionableCount = items.length - skippedCount;
  let completionPercent = 0;
  if (actionableCount > 0) {
    completionPercent = Math.round((earnedFraction / actionableCount) * 100);
  } else if (skippedCount > 0) {
    completionPercent = 100;
  }

  return {
    totalTasks: items.length,
    doneCount,
    partialCount,
    skippedCount,
    missedCount,
    pendingCount,
    completionPercent,
    totalEstimatedMinutes,
    totalActualMinutes,
    exceedsWorkloadLimit: totalEstimatedMinutes > workloadLimitMinutes,
  };
}
