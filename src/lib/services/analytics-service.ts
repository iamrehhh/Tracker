import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { TZDate } from '@date-fns/tz';
import { getDb, schema } from '@/lib/db';
import { computeAnalyticsDashboard, type AnalyticsTaskRecord } from '@/lib/engine/analytics';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { listGoalsWithProgress } from './goal-service';
import { getGamificationSummary } from './gamification-service';
import type { UserProfile } from '@/lib/auth/session';
import type { GoalCategory } from '@/types/domain';

export type AnalyticsRange = '7d' | '30d' | '90d' | 'ytd';

export async function getAnalyticsDashboardData(
  userId: string,
  profile: UserProfile,
  opts?: { range?: AnalyticsRange; category?: GoalCategory },
) {
  const db = getDb();
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const range = opts?.range ?? '30d';

  const startDate =
    range === '7d'
      ? addDaysToDateString(todayStr, -6)
      : range === '30d'
        ? addDaysToDateString(todayStr, -29)
        : range === '90d'
          ? addDaysToDateString(todayStr, -89)
          : `${todayStr.slice(0, 4)}-01-01`;

  const [logs, tasksList, journalRows, goalsWithProgress] = await Promise.all([
    db
      .select()
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.userId, userId),
          gte(schema.taskLogs.date, startDate),
          lte(schema.taskLogs.date, todayStr),
        ),
      ),
    db
      .select()
      .from(schema.tasks)
      .where(eq(schema.tasks.userId, userId)),
    db
      .select({ date: schema.journalEntries.date, mood: schema.journalEntries.mood })
      .from(schema.journalEntries)
      .where(
        and(
          eq(schema.journalEntries.userId, userId),
          gte(schema.journalEntries.date, startDate),
          lte(schema.journalEntries.date, todayStr),
        ),
      ),
    listGoalsWithProgress(userId, profile),
  ]);

  const gamification = await getGamificationSummary(userId, profile, goalsWithProgress);

  const taskMap = new Map(tasksList.map((t) => [t.id, t]));
  const goalMap = new Map(goalsWithProgress.map((g) => [g.goal.id, g.goal.title]));

  // Include scheduled non-recurring tasks in range that had no log yet (treated as pending)
  const loggedKeys = new Set(logs.map((l) => `${l.taskId}:${l.date}`));
  const records: AnalyticsTaskRecord[] = [];

  for (const log of logs) {
    const t = taskMap.get(log.taskId);
    if (!t) continue;
    if (opts?.category && t.category !== opts.category) continue;
    const completedHourLocal = log.completedAt
      ? new TZDate(log.completedAt, profile.timezone).getHours()
      : null;

    records.push({
      date: log.date,
      category: t.category,
      goalId: t.goalId,
      goalTitle: t.goalId ? (goalMap.get(t.goalId) ?? null) : null,
      status: log.status,
      completionPercent: log.completionPercent,
      estimatedMinutes: t.estimatedMinutes,
      actualMinutes: log.actualMinutes,
      scheduledTime: t.scheduledTime,
      completedHourLocal,
      missReasonTag: log.missReasonTag,
    });
  }

  for (const t of tasksList) {
    if (t.recurrenceRule || t.archived) continue;
    if (t.scheduledDate < startDate || t.scheduledDate > todayStr) continue;
    if (opts?.category && t.category !== opts.category) continue;
    if (loggedKeys.has(`${t.id}:${t.scheduledDate}`)) continue;

    records.push({
      date: t.scheduledDate,
      category: t.category,
      goalId: t.goalId,
      goalTitle: t.goalId ? (goalMap.get(t.goalId) ?? null) : null,
      status: 'pending',
      completionPercent: 0,
      estimatedMinutes: t.estimatedMinutes,
      actualMinutes: 0,
      scheduledTime: t.scheduledTime,
      completedHourLocal: null,
      missReasonTag: null,
    });
  }

  const dashboard = computeAnalyticsDashboard({
    records,
    journalRecords: journalRows,
    weekStartsOn: profile.weekStartsOn,
  });

  const filteredGoals = opts?.category
    ? goalsWithProgress.filter((g) => g.goal.category === opts.category)
    : goalsWithProgress;

  const goalPace = filteredGoals
    .filter((g) => g.goal.status !== 'dropped')
    .map((g) => ({
      title: g.goal.title,
      actualPercent: g.progress.progressPercent,
      expectedPercent: g.progress.expectedPercent,
      pace: g.progress.pace,
    }));

  // Keep inArray unused check clean
  void inArray;

  return {
    range,
    startDate,
    endDate: todayStr,
    ...dashboard,
    goalPace,
    gamification,
  };
}
