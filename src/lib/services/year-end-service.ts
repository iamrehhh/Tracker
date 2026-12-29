import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { TZDate } from '@date-fns/tz';
import { getDb, schema } from '@/lib/db';
import { computeAnalyticsDashboard, type AnalyticsTaskRecord } from '@/lib/engine/analytics';
import { computeDailyExecutionStreak } from '@/lib/engine/streaks';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { listGoalsWithProgress } from './goal-service';
import { getHabitsDashboardData } from './habit-service';
import type { UserProfile } from '@/lib/auth/session';
import { GOAL_CATEGORY_LABELS } from '@/types/domain';

export type YearEndGoalOutcome = 'Achieved' | 'Partial' | 'Not achieved' | 'Dropped';

export interface YearEndReportData {
  year: number;
  todayDate: string;
  isYearSoFar: boolean;
  goals: {
    id: string;
    title: string;
    categoryLabel: string;
    type: string;
    actualValue: number;
    targetValue: number;
    unit: string | null;
    progressPercent: number;
    outcome: YearEndGoalOutcome;
    ruleSummary: string;
    dropReason: string | null;
    alreadyCarriedForward: boolean;
  }[];
  summary: {
    totalTasksCompleted: number;
    totalTasks: number;
    completionRate: number;
    totalFocusHours: number;
    longestExecutionStreak: number;
    longestHabitStreakLabel: string;
    bestMonth: { month: string; completionPercent: number } | null;
    worstMonth: { month: string; completionPercent: number } | null;
    mostProductiveWeekday: { weekday: string; completionPercent: number } | null;
    mostProductiveTimeOfDay: { bucket: string; completionPercent: number } | null;
  };
  missReasons: { reason: string; count: number }[];
  moodTrend: { month: string; averageMood: number }[];
  categoryBreakdown: {
    category: string;
    completionPercent: number;
    totalTasks: number;
    missedCount: number;
  }[];
  reflectionHighlights: {
    date: string;
    type: string;
    snippet: string;
  }[];
  annualReflection: {
    biggestWins: string;
    hardestLessons: string;
    nextYearTheme: string;
  };
}

export async function getYearEndReportData(
  userId: string,
  year: number,
  profile: UserProfile,
): Promise<YearEndReportData> {
  const db = getDb();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const [
    goalsThisYear,
    nextYearGoals,
    tasksList,
    taskLogsYear,
    focusRows,
    journalRows,
    reviewsYear,
    habitsData,
  ] = await Promise.all([
    listGoalsWithProgress(userId, profile, { year, includeArchived: true }),
    db
      .select({ carriedFromGoalId: schema.yearlyGoals.carriedFromGoalId })
      .from(schema.yearlyGoals)
      .where(and(eq(schema.yearlyGoals.userId, userId), eq(schema.yearlyGoals.year, year + 1))),
    db.select().from(schema.tasks).where(eq(schema.tasks.userId, userId)),
    db
      .select()
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.userId, userId),
          gte(schema.taskLogs.date, yearStart),
          lte(schema.taskLogs.date, yearEnd),
        ),
      ),
    db
      .select()
      .from(schema.focusSessions)
      .where(
        and(
          eq(schema.focusSessions.userId, userId),
          eq(schema.focusSessions.status, 'completed'),
        ),
      ),
    db
      .select({ date: schema.journalEntries.date, mood: schema.journalEntries.mood })
      .from(schema.journalEntries)
      .where(
        and(
          eq(schema.journalEntries.userId, userId),
          gte(schema.journalEntries.date, yearStart),
          lte(schema.journalEntries.date, yearEnd),
        ),
      )
      .orderBy(asc(schema.journalEntries.date)),
    db
      .select()
      .from(schema.reviews)
      .where(
        and(
          eq(schema.reviews.userId, userId),
          gte(schema.reviews.periodStart, yearStart),
          lte(schema.reviews.periodStart, yearEnd),
        ),
      )
      .orderBy(asc(schema.reviews.periodStart)),
    getHabitsDashboardData(userId, profile),
  ]);

  const carriedIds = new Set(
    nextYearGoals.map((g) => g.carriedFromGoalId).filter((id): id is string => Boolean(id)),
  );

  const goals = goalsThisYear.map(({ goal, progress }) => {
    let outcome: YearEndGoalOutcome;
    if (goal.status === 'dropped') {
      outcome = 'Dropped';
    } else if (goal.status === 'achieved' || progress.meetsAchievementRule) {
      outcome = 'Achieved';
    } else if (progress.progressPercent > 0) {
      outcome = 'Partial';
    } else {
      outcome = 'Not achieved';
    }

    return {
      id: goal.id,
      title: goal.title,
      categoryLabel: GOAL_CATEGORY_LABELS[goal.category],
      type: goal.type,
      actualValue: progress.actualValue,
      targetValue: progress.targetValue,
      unit: goal.unit,
      progressPercent: progress.progressPercent,
      outcome,
      ruleSummary: progress.ruleSummary,
      dropReason: goal.dropReason,
      alreadyCarriedForward: carriedIds.has(goal.id),
    };
  });

  const taskMap = new Map(tasksList.map((t) => [t.id, t]));
  const goalTitleMap = new Map(goalsThisYear.map((g) => [g.goal.id, g.goal.title]));

  const analyticsRecords: AnalyticsTaskRecord[] = [];
  const streakMap = new Map<
    string,
    { date: string; doneOrPartialCount: number; missedCount: number; pendingCount: number }
  >();

  for (const log of taskLogsYear) {
    const task = taskMap.get(log.taskId);
    if (!task) continue;
    const completedHourLocal = log.completedAt
      ? new TZDate(log.completedAt, profile.timezone).getHours()
      : null;

    analyticsRecords.push({
      date: log.date,
      category: task.category,
      goalId: task.goalId,
      goalTitle: task.goalId ? (goalTitleMap.get(task.goalId) ?? null) : null,
      status: log.status,
      completionPercent: log.completionPercent,
      estimatedMinutes: task.estimatedMinutes,
      actualMinutes: log.actualMinutes,
      scheduledTime: task.scheduledTime,
      completedHourLocal,
      missReasonTag: log.missReasonTag,
    });

    const sEntry = streakMap.get(log.date) ?? {
      date: log.date,
      doneOrPartialCount: 0,
      missedCount: 0,
      pendingCount: 0,
    };
    if (log.status === 'done' || log.status === 'partial') sEntry.doneOrPartialCount += 1;
    else if (log.status === 'missed') sEntry.missedCount += 1;
    else if (log.status === 'pending') sEntry.pendingCount += 1;
    streakMap.set(log.date, sEntry);
  }

  const analytics = computeAnalyticsDashboard({
    records: analyticsRecords,
    journalRecords: journalRows,
    weekStartsOn: profile.weekStartsOn,
  });

  const executionStreak = computeDailyExecutionStreak(
    Array.from(streakMap.values()),
    todayDate <= yearEnd ? todayDate : yearEnd,
  );

  // Focus hours (from completed focus sessions in this year + task log actualMinutes fallback)
  const focusSessionsYear = focusRows.filter((s) => {
    const d = getPlannerDateInTimezone(s.startedAt, profile.timezone, profile.dayStartsAt);
    return d >= yearStart && d <= yearEnd;
  });
  const sessionMinutes = focusSessionsYear.reduce((sum, s) => sum + (s.actualMinutes ?? 0), 0);
  const totalMinutes = Math.max(sessionMinutes, analytics.overall.totalActualMinutes);
  const totalFocusHours = Math.round((totalMinutes / 60) * 10) / 10;

  // Best & worst month
  const sortedMonths = [...analytics.monthlyTrend].sort(
    (a, b) => b.completionPercent - a.completionPercent,
  );
  const bestMonth = sortedMonths[0]
    ? { month: sortedMonths[0].month, completionPercent: sortedMonths[0].completionPercent }
    : null;
  const worstMonth =
    sortedMonths.length > 0
      ? {
          month: sortedMonths[sortedMonths.length - 1].month,
          completionPercent: sortedMonths[sortedMonths.length - 1].completionPercent,
        }
      : null;

  // Most productive weekday & time of day
  const activeWeekdays = analytics.weekdayStats.filter((w) => w.totalTasks > 0);
  const bestWeekday =
    activeWeekdays.sort((a, b) => b.completionPercent - a.completionPercent)[0] ?? null;

  const activeTimeBuckets = analytics.timeOfDayStats.filter((t) => t.totalTasks > 0);
  const bestTimeBucket =
    activeTimeBuckets.sort((a, b) => b.completionPercent - a.completionPercent)[0] ?? null;

  // Longest habit streak
  const topHabit = [...habitsData.habits].sort(
    (a, b) => b.streaks.longestStreak - a.streaks.longestStreak,
  )[0];
  const longestHabitStreakLabel = topHabit
    ? `${topHabit.streaks.longestStreak}${topHabit.streaks.streakUnit === 'weeks' ? 'w' : 'd'} (${topHabit.habit.title})`
    : '—';

  // Mood trend per month
  const moodByMonth = new Map<string, number[]>();
  for (const j of journalRows) {
    if (j.mood === null) continue;
    const m = j.date.slice(0, 7);
    const arr = moodByMonth.get(m) ?? [];
    arr.push(j.mood);
    moodByMonth.set(m, arr);
  }
  const moodTrend = Array.from(moodByMonth.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, vals]) => ({
      month,
      averageMood: Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10,
    }));

  // Reflection highlights & annual reflection
  const annualRow = reviewsYear.find((r) => r.type === 'yearly' && r.periodStart === yearStart);
  const reflectionHighlights = reviewsYear
    .filter((r) => r.type !== 'yearly')
    .map((r) => {
      const ans = r.reflectionAnswers ?? {};
      const snippet =
        ans.whatWentWell || ans.whatWorked || ans.whatToChange || ans.whatToImprove || '';
      return {
        date: r.periodStart,
        type: r.type,
        snippet: snippet.trim(),
      };
    })
    .filter((h) => h.snippet.length > 0)
    .slice(-12);

  const annualAns = annualRow?.reflectionAnswers ?? {};

  return {
    year,
    todayDate,
    isYearSoFar: todayDate < yearEnd,
    goals,
    summary: {
      totalTasksCompleted: analytics.overall.doneCount,
      totalTasks: analytics.overall.totalTasks,
      completionRate: analytics.overall.completionPercent,
      totalFocusHours,
      longestExecutionStreak: executionStreak.longestStreak,
      longestHabitStreakLabel,
      bestMonth,
      worstMonth,
      mostProductiveWeekday: bestWeekday
        ? { weekday: bestWeekday.weekday, completionPercent: bestWeekday.completionPercent }
        : null,
      mostProductiveTimeOfDay: bestTimeBucket
        ? { bucket: bestTimeBucket.bucket, completionPercent: bestTimeBucket.completionPercent }
        : null,
    },
    missReasons: analytics.missReasonBreakdown,
    moodTrend,
    categoryBreakdown: analytics.categoryBreakdown.map((c) => ({
      category: c.category,
      completionPercent: c.completionPercent,
      totalTasks: c.totalTasks,
      missedCount: c.missedCount,
    })),
    reflectionHighlights,
    annualReflection: {
      biggestWins: annualAns.biggestWins ?? '',
      hardestLessons: annualAns.hardestLessons ?? '',
      nextYearTheme: annualAns.nextYearTheme ?? '',
    },
  };
}
