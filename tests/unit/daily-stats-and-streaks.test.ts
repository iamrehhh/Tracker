import { describe, expect, it } from 'vitest';
import { computeDailyStats } from '@/lib/engine/daily-stats';
import { computeDailyExecutionStreak } from '@/lib/engine/streaks';

describe('daily stats & streak calculations', () => {
  it('excludes intentional skipped tasks from penalty and detects workload overflow', () => {
    const stats = computeDailyStats(
      [
        { status: 'done', completionPercent: 100, estimatedMinutes: 120, actualMinutes: 110 },
        { status: 'partial', completionPercent: 50, estimatedMinutes: 240, actualMinutes: 120 },
        { status: 'skipped', completionPercent: 0, estimatedMinutes: 180, actualMinutes: 0 },
        { status: 'missed', completionPercent: 0, estimatedMinutes: 150, actualMinutes: 0 },
      ],
      480,
    );

    // Actionable = 3 (done + partial + missed). Earned = 1 + 0.5 + 0 = 1.5 => 50%
    expect(stats.completionPercent).toBe(50);
    // Skipped task time excluded from workload: 120 + 240 + 150 = 510 > 480
    expect(stats.totalEstimatedMinutes).toBe(510);
    expect(stats.exceedsWorkloadLimit).toBe(true);
    expect(stats.totalActualMinutes).toBe(230);
  });

  it('computes current and longest streak without prematurely breaking on in-progress today', () => {
    const res = computeDailyExecutionStreak(
      [
        { date: '2026-12-11', doneOrPartialCount: 2, missedCount: 0, pendingCount: 0 },
        { date: '2026-12-12', doneOrPartialCount: 1, missedCount: 1, pendingCount: 0 }, // miss breaks streak
        { date: '2026-12-13', doneOrPartialCount: 3, missedCount: 0, pendingCount: 0 },
        { date: '2026-12-14', doneOrPartialCount: 2, missedCount: 0, pendingCount: 0 },
        { date: '2026-12-15', doneOrPartialCount: 1, missedCount: 0, pendingCount: 0 },
        { date: '2026-12-16', doneOrPartialCount: 0, missedCount: 0, pendingCount: 2 }, // today in progress
      ],
      '2026-12-16',
    );

    expect(res.currentStreak).toBe(3);
    expect(res.longestStreak).toBe(3);
  });
});
