import { describe, expect, it } from 'vitest';
import { calculateGoalProgress } from '@/lib/engine/goal-progress';

describe('goal progress calculation engine', () => {
  it('calculates measurable goal progress including partial completions and excludes skipped/missed', () => {
    const result = calculateGoalProgress({
      goal: {
        id: 'g1',
        year: 2026,
        type: 'measurable',
        targetValue: 24,
        status: 'active',
        deadline: '2026-12-31',
        createdAtDate: '2026-01-01',
        achievementRule: { mode: 'total', minPercent: 100 },
      },
      taskLogs: [
        { date: '2026-02-01', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-03-01', status: 'partial', completionPercent: 50, contributionValue: 1 },
        { date: '2026-04-01', status: 'skipped', completionPercent: 0, contributionValue: 1 },
        { date: '2026-05-01', status: 'missed', completionPercent: 0, contributionValue: 1 },
        { date: '2026-06-01', status: 'done', completionPercent: 100, contributionValue: 10.5 },
      ],
      asOfDate: '2026-07-01',
    });

    // 1 + 0.5 + 0 + 0 + 10.5 = 12 out of 24 => 50%
    expect(result.actualValue).toBe(12);
    expect(result.progressPercent).toBe(50);
    expect(result.pace).toBe('on_track');
    expect(result.meetsAchievementRule).toBe(false);
    expect(result.projectedFinishDate).not.toBeNull();
  });

  it('enforces weekly quota achievement rule (4x/week) without letting 7 sessions in one week overflow into another', () => {
    const result = calculateGoalProgress({
      goal: {
        id: 'g2',
        year: 2026,
        type: 'habit',
        targetValue: 16,
        status: 'active',
        deadline: '2026-12-31',
        createdAtDate: '2026-01-01',
        achievementRule: { mode: 'weekly_quota', sessionsPerWeek: 4, minPercent: 100 },
      },
      taskLogs: [
        // Week of 2026-12-07 (Mon-Sun): 6 done sessions, capped at 4
        { date: '2026-12-07', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-08', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-09', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-10', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-11', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-12', status: 'done', completionPercent: 100, contributionValue: 1 },
        // Week of 2026-12-14: 2 done sessions
        { date: '2026-12-14', status: 'done', completionPercent: 100, contributionValue: 1 },
        { date: '2026-12-15', status: 'done', completionPercent: 100, contributionValue: 1 },
      ],
      asOfDate: '2026-12-16',
      weekStartsOn: 'monday',
    });

    // 4 + 2 = 6 (NOT 8)
    expect(result.actualValue).toBe(6);
    expect(result.progressPercent).toBe(37.5);
    expect(result.pace).toBe('behind');
  });

  it('calculates weighted milestone goals and marks dropped goals cleanly', () => {
    const milestoneRes = calculateGoalProgress({
      goal: {
        id: 'g3',
        year: 2026,
        type: 'milestone',
        targetValue: 100,
        status: 'active',
        deadline: '2026-12-31',
        createdAtDate: '2026-01-01',
        achievementRule: { mode: 'milestone_weight', minPercent: 100 },
      },
      taskLogs: [],
      milestones: [
        { status: 'completed', weight: 3 },
        { status: 'in_progress', weight: 1 },
      ],
      asOfDate: '2026-09-01',
    });

    expect(milestoneRes.progressPercent).toBe(75);
    expect(milestoneRes.pace).toBe('on_track');

    const droppedRes = calculateGoalProgress({
      goal: {
        id: 'g4',
        year: 2026,
        type: 'measurable',
        targetValue: 10,
        status: 'dropped',
        deadline: '2026-12-31',
        createdAtDate: '2026-01-01',
        achievementRule: { mode: 'total', minPercent: 100 },
      },
      taskLogs: [{ date: '2026-03-01', status: 'done', completionPercent: 100, contributionValue: 2 }],
      asOfDate: '2026-12-16',
    });

    expect(droppedRes.pace).toBe('dropped');
    expect(droppedRes.projectedFinishDate).toBeNull();
    expect(droppedRes.actualValue).toBe(2);
  });
});
