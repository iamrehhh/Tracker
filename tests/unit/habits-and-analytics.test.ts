import { describe, expect, it } from 'vitest';
import { calculateHabitStreaks, isHabitScheduledOnDate } from '@/lib/engine/habit-streaks';
import { computeAnalyticsDashboard } from '@/lib/engine/analytics';

describe('habit streaks engine (schedule-aware)', () => {
  it('does not break streak on unscheduled days for Mon/Wed/Fri habits', () => {
    // Mon=1, Wed=3, Fri=5
    const habit = {
      id: 'h1',
      scheduleType: 'weekdays' as const,
      weekdays: [1, 3, 5],
      targetPerPeriod: 3,
      startDate: '2026-12-07', // Monday
    };

    // Tue Dec 8 is NOT scheduled
    expect(isHabitScheduledOnDate(habit, '2026-12-08')).toBe(false);
    expect(isHabitScheduledOnDate(habit, '2026-12-09')).toBe(true);

    const res = calculateHabitStreaks({
      habit,
      doneDates: [
        '2026-12-07', // Mon
        '2026-12-09', // Wed
        '2026-12-11', // Fri
        '2026-12-14', // Mon
        '2026-12-16', // Wed
      ],
      todayDate: '2026-12-16',
    });

    expect(res.currentStreak).toBe(5);
    expect(res.longestStreak).toBe(5);
    expect(res.weeklyConsistencyPercent).toBe(100);
  });

  it('tracks consecutive met weeks for X-times-per-week habits', () => {
    const habit = {
      id: 'h2',
      scheduleType: 'times_per_week' as const,
      weekdays: null,
      targetPerPeriod: 3,
      startDate: '2026-12-01',
    };

    const res = calculateHabitStreaks({
      habit,
      doneDates: [
        // Week 1 (Nov 30 - Dec 6): 3 done -> met
        '2026-12-01',
        '2026-12-03',
        '2026-12-05',
        // Week 2 (Dec 7 - Dec 13): 3 done -> met
        '2026-12-07',
        '2026-12-09',
        '2026-12-12',
        // Week 3 (Dec 14 - Dec 20, current): 1 done so far -> streak 2w preserved
        '2026-12-15',
      ],
      todayDate: '2026-12-16',
      weekStartsOn: 'monday',
    });

    expect(res.streakUnit).toBe('weeks');
    expect(res.currentStreak).toBe(2);
    expect(res.longestStreak).toBe(2);
  });
});

describe('analytics engine', () => {
  it('computes trends, time-of-day productivity, and mood correlation', () => {
    const res = computeAnalyticsDashboard({
      records: [
        {
          date: '2026-12-15',
          category: 'career',
          goalId: 'g1',
          goalTitle: 'Launch Aim',
          status: 'done',
          completionPercent: 100,
          estimatedMinutes: 60,
          actualMinutes: 55,
          scheduledTime: '08:00',
          completedHourLocal: 8,
          missReasonTag: null,
        },
        {
          date: '2026-12-16',
          category: 'health',
          goalId: null,
          goalTitle: null,
          status: 'missed',
          completionPercent: 0,
          estimatedMinutes: 45,
          actualMinutes: 0,
          scheduledTime: '19:00',
          completedHourLocal: null,
          missReasonTag: 'low_energy',
        },
      ],
      journalRecords: [
        { date: '2026-12-15', mood: 5 },
        { date: '2026-12-16', mood: 2 },
      ],
      weekStartsOn: 'monday',
    });

    expect(res.overall.completionPercent).toBe(50);
    expect(res.moodCorrelation).toEqual([
      { date: '2026-12-15', mood: 5, completionPercent: 100 },
      { date: '2026-12-16', mood: 2, completionPercent: 0 },
    ]);
    expect(res.missReasonBreakdown[0]).toEqual({ reason: 'Low energy', count: 1 });
  });
});
