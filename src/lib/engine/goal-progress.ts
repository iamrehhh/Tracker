import type {
  AchievementRule,
  GoalStatus,
  GoalType,
  MilestoneStatus,
  TaskStatus,
  WeekStart,
} from '@/types/domain';
import { addDaysToDateString, diffDaysDateStrings, getWeekBounds } from './timezone';

export interface GoalCalculationInput {
  id: string;
  year: number;
  type: GoalType;
  targetValue: number;
  status: GoalStatus;
  deadline: string; // YYYY-MM-DD
  createdAtDate: string; // YYYY-MM-DD in user TZ
  achievementRule: AchievementRule;
}

export interface LinkedTaskLogInput {
  date: string; // YYYY-MM-DD
  status: TaskStatus;
  completionPercent: number;
  contributionValue: number;
}

export interface LinkedHabitLogInput {
  date: string; // YYYY-MM-DD
  done: boolean;
}

export interface LinkedMilestoneInput {
  status: MilestoneStatus;
  weight: number;
}

export type PaceStatus = 'on_track' | 'slightly_behind' | 'behind' | 'achieved' | 'dropped';

export interface GoalProgressResult {
  goalId: string;
  actualValue: number;
  targetValue: number;
  progressPercent: number;
  expectedPercent: number;
  pace: PaceStatus;
  projectedFinishDate: string | null;
  meetsAchievementRule: boolean;
  ruleSummary: string;
}

function getEffectiveTaskFraction(status: TaskStatus, completionPercent: number): number {
  if (status === 'done') {
    return 1;
  }
  if (status === 'partial') {
    return Math.min(100, Math.max(0, completionPercent)) / 100;
  }
  return 0;
}

function formatRuleSummary(type: GoalType, targetValue: number, rule: AchievementRule): string {
  if (rule.mode === 'weekly_quota') {
    return `Counts as met at ${rule.sessionsPerWeek}x/week${rule.minPercent < 100 ? ` (${rule.minPercent}%+ total)` : ''}`;
  }
  if (type === 'milestone' || rule.mode === 'milestone_weight') {
    return `Weighted milestones (${rule.minPercent}%+ to achieve)`;
  }
  return `Target ${targetValue} (${rule.minPercent}%+ to achieve)`;
}

/**
 * Pure single-source-of-truth goal progress, pace, and projection engine.
 * Never reads a stored progress column—always derives from logs & milestones.
 */
export function calculateGoalProgress(params: {
  goal: GoalCalculationInput;
  taskLogs: LinkedTaskLogInput[];
  habitLogs?: LinkedHabitLogInput[];
  milestones?: LinkedMilestoneInput[];
  asOfDate: string; // YYYY-MM-DD in user TZ
  weekStartsOn?: WeekStart;
}): GoalProgressResult {
  const {
    goal,
    taskLogs,
    habitLogs = [],
    milestones = [],
    asOfDate,
    weekStartsOn = 'monday',
  } = params;

  const targetValue = Math.max(0.01, Number(goal.targetValue) || 1);
  const rule = goal.achievementRule ?? { mode: 'total', minPercent: 100 };

  let actualValue = 0;

  if (goal.type === 'milestone') {
    const totalWeight = milestones.reduce((sum, m) => sum + Math.max(0, Number(m.weight) || 1), 0);
    const completedWeight = milestones
      .filter((m) => m.status === 'completed')
      .reduce((sum, m) => sum + Math.max(0, Number(m.weight) || 1), 0);

    if (totalWeight > 0) {
      actualValue = (completedWeight / totalWeight) * targetValue;
    } else {
      actualValue = 0;
    }
  } else if (rule.mode === 'weekly_quota') {
    // Group qualifying sessions by week (Monday/Sunday boundary) and cap per week at sessionsPerWeek
    const sessionsByWeek = new Map<string, number>();

    for (const log of taskLogs) {
      const frac = getEffectiveTaskFraction(log.status, log.completionPercent);
      if (frac > 0) {
        const { start } = getWeekBounds(log.date, weekStartsOn);
        const current = sessionsByWeek.get(start) ?? 0;
        // Each qualifying task adds its contribution (typically 1 session) scaled by completion
        sessionsByWeek.set(start, current + log.contributionValue * frac);
      }
    }

    for (const hLog of habitLogs) {
      if (hLog.done) {
        const { start } = getWeekBounds(hLog.date, weekStartsOn);
        const current = sessionsByWeek.get(start) ?? 0;
        sessionsByWeek.set(start, current + 1);
      }
    }

    for (const weeklyCount of sessionsByWeek.values()) {
      actualValue += Math.min(rule.sessionsPerWeek, weeklyCount);
    }
  } else if (goal.type === 'habit') {
    const habitDoneCount = habitLogs.filter((h) => h.done).length;
    const taskContribution = taskLogs.reduce((sum, log) => {
      const frac = getEffectiveTaskFraction(log.status, log.completionPercent);
      return sum + log.contributionValue * frac;
    }, 0);
    actualValue = habitDoneCount + taskContribution;
  } else {
    // Measurable goal
    actualValue = taskLogs.reduce((sum, log) => {
      const frac = getEffectiveTaskFraction(log.status, log.completionPercent);
      return sum + log.contributionValue * frac;
    }, 0);
  }

  actualValue = Math.round(actualValue * 100) / 100;
  const rawPercent = (actualValue / targetValue) * 100;
  const progressPercent = Math.min(100, Math.max(0, Math.round(rawPercent * 10) / 10));

  const minPercent = rule.minPercent ?? 100;
  const meetsAchievementRule = progressPercent >= minPercent;

  // Compute expected progress along [yearStart/createdAt .. deadline]
  const yearStart = `${goal.year}-01-01`;
  const effectiveStart = goal.createdAtDate > yearStart && goal.createdAtDate <= goal.deadline
    ? goal.createdAtDate
    : yearStart;

  const totalSpanDays = Math.max(1, diffDaysDateStrings(effectiveStart, goal.deadline));
  const rawElapsed = diffDaysDateStrings(effectiveStart, asOfDate);
  const clampedElapsed = Math.min(totalSpanDays, Math.max(0, rawElapsed));
  const expectedPercent = Math.round((clampedElapsed / totalSpanDays) * 1000) / 10;

  let pace: PaceStatus;
  if (goal.status === 'dropped') {
    pace = 'dropped';
  } else if (goal.status === 'achieved' || meetsAchievementRule) {
    pace = 'achieved';
  } else {
    const delta = progressPercent - expectedPercent;
    if (delta >= -5) {
      pace = 'on_track';
    } else if (delta >= -20) {
      pace = 'slightly_behind';
    } else {
      pace = 'behind';
    }
  }

  let projectedFinishDate: string | null = null;
  if (goal.status !== 'dropped' && !meetsAchievementRule && actualValue > 0 && rawElapsed > 0) {
    const dailyVelocity = actualValue / Math.max(1, rawElapsed);
    const remainingValue = Math.max(0, targetValue - actualValue);
    const daysNeeded = Math.ceil(remainingValue / dailyVelocity);
    if (daysNeeded <= 3650) {
      projectedFinishDate = addDaysToDateString(asOfDate, daysNeeded);
    }
  } else if (meetsAchievementRule && goal.status !== 'dropped') {
    projectedFinishDate = asOfDate;
  }

  return {
    goalId: goal.id,
    actualValue,
    targetValue,
    progressPercent,
    expectedPercent,
    pace,
    projectedFinishDate,
    meetsAchievementRule,
    ruleSummary: formatRuleSummary(goal.type, targetValue, rule),
  };
}
