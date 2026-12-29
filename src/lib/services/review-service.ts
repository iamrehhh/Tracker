import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { getDb, schema } from '@/lib/db';
import { computeDailyStats } from '@/lib/engine/daily-stats';
import { computeDailyExecutionStreak } from '@/lib/engine/streaks';
import { addDaysToDateString, getPlannerDateInTimezone, getWeekBounds } from '@/lib/engine/timezone';
import { getDayPlannerData, getTasksExpandedForRange, updateTaskLogStatus } from './task-service';
import type { UserProfile } from '@/lib/auth/session';
import type { MissReasonTag } from '@/types/domain';

export interface DailyReviewPayload {
  date: string;
  todayDate: string;
  isLocked: boolean;
  stats: Awaited<ReturnType<typeof getDayPlannerData>>['stats'];
  streak: { currentStreak: number; longestStreak: number };
  goalChangesToday: {
    goalId: string;
    goalTitle: string;
    tasksCompletedToday: number;
    contributionToday: number;
    unit: string | null;
  }[];
  needsReasonTasks: {
    taskId: string;
    title: string;
    status: string;
    completionPercent: number;
    missReasonTag: MissReasonTag | null;
    missReasonNote: string | null;
  }[];
  rolloverCandidates: {
    taskId: string;
    title: string;
    status: string;
    rolloverAction: string;
    goalTitle: string | null;
    estimatedMinutes: number;
  }[];
  reflectionAnswers: {
    whatWentWell: string;
    whatToImprove: string;
  };
  linkedJournal: {
    mood: number | null;
    tags: string[];
    excerpt: string;
    isEncrypted: boolean;
  } | null;
}

export interface PeriodReviewPayload {
  type: 'weekly' | 'monthly';
  periodStart: string;
  periodEnd: string;
  stats: {
    totalTasks: number;
    doneCount: number;
    partialCount: number;
    skippedCount: number;
    missedCount: number;
    completionPercent: number;
    totalActualMinutes: number;
  };
  bestDay: { date: string; completionPercent: number } | null;
  worstDay: { date: string; completionPercent: number } | null;
  goalChanges: {
    goalId: string;
    goalTitle: string;
    contribution: number;
    unit: string | null;
  }[];
  topMissedReasons: { tag: MissReasonTag; count: number; percent: number }[];
  habitConsistencyPercent: number | null;
  moodAverage: number | null;
  reflectionAnswers: {
    whatWorked: string;
    whatDidnt: string;
    whatToChange: string;
  };
}

export interface MissReasonSummaryPayload {
  startDate: string;
  endDate: string;
  totalMissedOrPartial: number;
  byReason: { tag: MissReasonTag | 'untagged'; count: number; percent: number }[];
  recentEntries: {
    taskId: string;
    title: string;
    date: string;
    status: string;
    tag: MissReasonTag | null;
    note: string | null;
    category: string;
  }[];
}

export async function getDailyReviewData(
  userId: string,
  dateStr: string,
  profile: UserProfile,
): Promise<DailyReviewPayload> {
  const db = getDb();
  const planner = await getDayPlannerData(userId, dateStr, profile);

  const ninetyDaysAgo = addDaysToDateString(dateStr, -90);
  const [recentLogs, journalRow] = await Promise.all([
    db
      .select({
        date: schema.taskLogs.date,
        status: schema.taskLogs.status,
      })
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.userId, userId),
          gte(schema.taskLogs.date, ninetyDaysAgo),
          lte(schema.taskLogs.date, dateStr),
        ),
      ),
    db
      .select()
      .from(schema.journalEntries)
      .where(
        and(eq(schema.journalEntries.userId, userId), eq(schema.journalEntries.date, dateStr)),
      )
      .limit(1),
  ]);

  const byDate = new Map<
    string,
    { date: string; doneOrPartialCount: number; missedCount: number; pendingCount: number }
  >();
  for (const log of recentLogs) {
    const entry = byDate.get(log.date) ?? {
      date: log.date,
      doneOrPartialCount: 0,
      missedCount: 0,
      pendingCount: 0,
    };
    if (log.status === 'done' || log.status === 'partial') entry.doneOrPartialCount += 1;
    else if (log.status === 'missed') entry.missedCount += 1;
    else if (log.status === 'pending') entry.pendingCount += 1;
    byDate.set(log.date, entry);
  }

  const streak = computeDailyExecutionStreak(Array.from(byDate.values()), dateStr);

  const goalMap = new Map<
    string,
    { goalId: string; goalTitle: string; tasksCompletedToday: number; contributionToday: number; unit: string | null }
  >();
  const linkedGoalIds = Array.from(
    new Set(planner.tasks.map((t) => t.task.goalId).filter((id): id is string => Boolean(id))),
  );
  const goalUnits = new Map<string, string | null>();
  if (linkedGoalIds.length > 0) {
    const goalRows = await db
      .select({ id: schema.yearlyGoals.id, unit: schema.yearlyGoals.unit })
      .from(schema.yearlyGoals)
      .where(eq(schema.yearlyGoals.userId, userId));
    for (const g of goalRows) goalUnits.set(g.id, g.unit);
  }

  for (const item of planner.tasks) {
    if (!item.task.goalId || !item.goalTitle) continue;
    const frac =
      item.effectiveStatus === 'done'
        ? 1
        : item.effectiveStatus === 'partial'
          ? item.effectiveCompletionPercent / 100
          : 0;
    if (frac <= 0) continue;

    const curr = goalMap.get(item.task.goalId) ?? {
      goalId: item.task.goalId,
      goalTitle: item.goalTitle,
      tasksCompletedToday: 0,
      contributionToday: 0,
      unit: goalUnits.get(item.task.goalId) ?? null,
    };
    curr.tasksCompletedToday += 1;
    curr.contributionToday =
      Math.round((curr.contributionToday + (Number(item.task.contributionValue) || 1) * frac) * 100) /
      100;
    goalMap.set(item.task.goalId, curr);
  }

  const needsReasonTasks = planner.tasks
    .filter((t) => t.effectiveStatus === 'missed' || t.effectiveStatus === 'partial')
    .map((t) => ({
      taskId: t.task.id,
      title: t.task.title,
      status: t.effectiveStatus,
      completionPercent: t.effectiveCompletionPercent,
      missReasonTag: t.log?.missReasonTag ?? null,
      missReasonNote: t.log?.missReasonNote ?? null,
    }));

  const rolloverCandidates = planner.tasks
    .filter(
      (t) =>
        t.effectiveStatus === 'pending' ||
        t.effectiveStatus === 'missed' ||
        t.effectiveStatus === 'partial',
    )
    .map((t) => ({
      taskId: t.task.id,
      title: t.task.title,
      status: t.effectiveStatus,
      rolloverAction: t.log?.rolloverAction ?? 'none',
      goalTitle: t.goalTitle,
      estimatedMinutes: t.task.estimatedMinutes,
    }));

  const [existingReview] = await db
    .select()
    .from(schema.reviews)
    .where(
      and(
        eq(schema.reviews.userId, userId),
        eq(schema.reviews.type, 'daily'),
        eq(schema.reviews.periodStart, dateStr),
      ),
    )
    .limit(1);

  const autoStatsSnapshot = {
    stats: planner.stats,
    streak,
    goalChangesToday: Array.from(goalMap.values()),
  };

  if (existingReview) {
    await db
      .update(schema.reviews)
      .set({ autoStats: autoStatsSnapshot })
      .where(eq(schema.reviews.id, existingReview.id));
  } else {
    await db
      .insert(schema.reviews)
      .values({
        userId,
        type: 'daily',
        periodStart: dateStr,
        periodEnd: dateStr,
        autoStats: autoStatsSnapshot,
        reflectionAnswers: { whatWentWell: '', whatToImprove: '' },
      })
      .onConflictDoNothing();
  }

  const answers = existingReview?.reflectionAnswers ?? {};
  const j = journalRow[0];

  return {
    date: dateStr,
    todayDate: getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt),
    isLocked: planner.isLocked,
    stats: planner.stats,
    streak,
    goalChangesToday: Array.from(goalMap.values()),
    needsReasonTasks,
    rolloverCandidates,
    reflectionAnswers: {
      whatWentWell: answers.whatWentWell ?? '',
      whatToImprove: answers.whatToImprove ?? '',
    },
    linkedJournal: j
      ? {
          mood: j.mood,
          tags: j.tags ?? [],
          excerpt: j.isEncrypted ? 'Encrypted diary entry' : (j.contentText ?? '').slice(0, 220),
          isEncrypted: j.isEncrypted,
        }
      : null,
  };
}

export async function getPeriodReviewData(
  userId: string,
  type: 'weekly' | 'monthly',
  anchorDateStr: string,
  profile: UserProfile,
): Promise<PeriodReviewPayload> {
  const db = getDb();

  let periodStart: string;
  let periodEnd: string;
  if (type === 'weekly') {
    const bounds = getWeekBounds(anchorDateStr, profile.weekStartsOn);
    periodStart = bounds.start;
    periodEnd = bounds.end;
  } else {
    const anchor = parseISO(`${anchorDateStr}T12:00:00Z`);
    periodStart = format(startOfMonth(anchor), 'yyyy-MM-dd');
    periodEnd = format(endOfMonth(anchor), 'yyyy-MM-dd');
  }

  const [expandedTasks, habitLogs, journalRows, goalRows, existingReview] = await Promise.all([
    getTasksExpandedForRange(userId, periodStart, periodEnd),
    db
      .select()
      .from(schema.habitLogs)
      .where(
        and(
          eq(schema.habitLogs.userId, userId),
          gte(schema.habitLogs.date, periodStart),
          lte(schema.habitLogs.date, periodEnd),
        ),
      ),
    db
      .select({ mood: schema.journalEntries.mood })
      .from(schema.journalEntries)
      .where(
        and(
          eq(schema.journalEntries.userId, userId),
          gte(schema.journalEntries.date, periodStart),
          lte(schema.journalEntries.date, periodEnd),
        ),
      ),
    db
      .select({ id: schema.yearlyGoals.id, unit: schema.yearlyGoals.unit })
      .from(schema.yearlyGoals)
      .where(eq(schema.yearlyGoals.userId, userId)),
    db
      .select()
      .from(schema.reviews)
      .where(
        and(
          eq(schema.reviews.userId, userId),
          eq(schema.reviews.type, type),
          eq(schema.reviews.periodStart, periodStart),
        ),
      )
      .limit(1),
  ]);

  const stats = computeDailyStats(
    expandedTasks.map((t) => ({
      status: t.effectiveStatus,
      completionPercent: t.effectiveCompletionPercent,
      estimatedMinutes: t.task.estimatedMinutes,
      actualMinutes: t.log?.actualMinutes ?? 0,
    })),
    profile.dailyWorkloadLimitMinutes,
  );

  // Per-day best & worst
  const byDay = new Map<string, typeof expandedTasks>();
  for (const t of expandedTasks) {
    const arr = byDay.get(t.occurrenceDate) ?? [];
    arr.push(t);
    byDay.set(t.occurrenceDate, arr);
  }

  let bestDay: { date: string; completionPercent: number } | null = null;
  let worstDay: { date: string; completionPercent: number } | null = null;

  for (const [d, items] of byDay.entries()) {
    const dStats = computeDailyStats(
      items.map((t) => ({
        status: t.effectiveStatus,
        completionPercent: t.effectiveCompletionPercent,
        estimatedMinutes: t.task.estimatedMinutes,
        actualMinutes: t.log?.actualMinutes ?? 0,
      })),
    );
    if (!bestDay || dStats.completionPercent > bestDay.completionPercent) {
      bestDay = { date: d, completionPercent: dStats.completionPercent };
    }
    if (!worstDay || dStats.completionPercent < worstDay.completionPercent) {
      worstDay = { date: d, completionPercent: dStats.completionPercent };
    }
  }

  // Goal changes in period
  const goalUnitMap = new Map(goalRows.map((g) => [g.id, g.unit]));
  const goalAgg = new Map<
    string,
    { goalId: string; goalTitle: string; contribution: number; unit: string | null }
  >();
  for (const item of expandedTasks) {
    if (!item.task.goalId || !item.goalTitle) continue;
    const frac =
      item.effectiveStatus === 'done'
        ? 1
        : item.effectiveStatus === 'partial'
          ? item.effectiveCompletionPercent / 100
          : 0;
    if (frac <= 0) continue;

    const existing = goalAgg.get(item.task.goalId) ?? {
      goalId: item.task.goalId,
      goalTitle: item.goalTitle,
      contribution: 0,
      unit: goalUnitMap.get(item.task.goalId) ?? null,
    };
    existing.contribution =
      Math.round((existing.contribution + (Number(item.task.contributionValue) || 1) * frac) * 100) /
      100;
    goalAgg.set(item.task.goalId, existing);
  }

  // Miss reason counts
  const missCounts = new Map<MissReasonTag, number>();
  let totalTagged = 0;
  for (const item of expandedTasks) {
    if (
      (item.effectiveStatus === 'missed' || item.effectiveStatus === 'partial') &&
      item.log?.missReasonTag
    ) {
      missCounts.set(
        item.log.missReasonTag,
        (missCounts.get(item.log.missReasonTag) ?? 0) + 1,
      );
      totalTagged += 1;
    }
  }

  const topMissedReasons = Array.from(missCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({
      tag,
      count,
      percent: totalTagged > 0 ? Math.round((count / totalTagged) * 100) : 0,
    }));

  const habitConsistencyPercent =
    habitLogs.length > 0
      ? Math.round((habitLogs.filter((h) => h.done).length / habitLogs.length) * 100)
      : null;

  const moodValues = journalRows
    .map((j) => j.mood)
    .filter((m): m is number => typeof m === 'number');
  const moodAverage =
    moodValues.length > 0
      ? Math.round((moodValues.reduce((s, m) => s + m, 0) / moodValues.length) * 10) / 10
      : null;

  const autoStatsSnapshot = {
    stats,
    bestDay,
    worstDay,
    goalChanges: Array.from(goalAgg.values()),
    topMissedReasons,
    habitConsistencyPercent,
    moodAverage,
  };

  if (existingReview[0]) {
    await db
      .update(schema.reviews)
      .set({ autoStats: autoStatsSnapshot })
      .where(eq(schema.reviews.id, existingReview[0].id));
  } else {
    await db
      .insert(schema.reviews)
      .values({
        userId,
        type,
        periodStart,
        periodEnd,
        autoStats: autoStatsSnapshot,
        reflectionAnswers: { whatWorked: '', whatDidnt: '', whatToChange: '' },
      })
      .onConflictDoNothing();
  }

  const answers = existingReview[0]?.reflectionAnswers ?? {};

  return {
    type,
    periodStart,
    periodEnd,
    stats: {
      totalTasks: stats.totalTasks,
      doneCount: stats.doneCount,
      partialCount: stats.partialCount,
      skippedCount: stats.skippedCount,
      missedCount: stats.missedCount,
      completionPercent: stats.completionPercent,
      totalActualMinutes: stats.totalActualMinutes,
    },
    bestDay,
    worstDay,
    goalChanges: Array.from(goalAgg.values()),
    topMissedReasons,
    habitConsistencyPercent,
    moodAverage,
    reflectionAnswers: {
      whatWorked: answers.whatWorked ?? '',
      whatDidnt: answers.whatDidnt ?? '',
      whatToChange: answers.whatToChange ?? '',
    },
  };
}

export async function getMissReasonAnalytics(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<MissReasonSummaryPayload> {
  const db = getDb();
  const logs = await db
    .select()
    .from(schema.taskLogs)
    .where(
      and(
        eq(schema.taskLogs.userId, userId),
        gte(schema.taskLogs.date, startDate),
        lte(schema.taskLogs.date, endDate),
        inArray(schema.taskLogs.status, ['missed', 'partial']),
      ),
    )
    .orderBy(desc(schema.taskLogs.date));

  const taskIds = Array.from(new Set(logs.map((l) => l.taskId)));
  const taskRows =
    taskIds.length > 0
      ? await db
          .select({
            id: schema.tasks.id,
            title: schema.tasks.title,
            category: schema.tasks.category,
          })
          .from(schema.tasks)
          .where(inArray(schema.tasks.id, taskIds))
      : [];
  const taskMap = new Map(taskRows.map((t) => [t.id, t]));

  const counts = new Map<MissReasonTag | 'untagged', number>();
  for (const log of logs) {
    const key = log.missReasonTag ?? 'untagged';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const total = logs.length;
  const byReason = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({
      tag,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }));

  const recentEntries = logs.slice(0, 30).map((log) => {
    const task = taskMap.get(log.taskId);
    return {
      taskId: log.taskId,
      title: task?.title ?? 'Task',
      date: log.date,
      status: log.status,
      tag: log.missReasonTag,
      note: log.missReasonNote,
      category: task?.category ?? 'personal',
    };
  });

  return {
    startDate,
    endDate,
    totalMissedOrPartial: total,
    byReason,
    recentEntries,
  };
}

export async function executeTaskRollover(params: {
  userId: string;
  taskId: string;
  sourceDate: string;
  action: 'moved_tomorrow' | 'rescheduled' | 'dropped';
  targetDate?: string;
  profile: UserProfile;
}) {
  const { userId, taskId, sourceDate, action, profile } = params;
  const db = getDb();

  const [sourceTask] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)))
    .limit(1);

  if (!sourceTask) {
    throw new Error('Task not found');
  }

  const destinationDate =
    action === 'moved_tomorrow'
      ? addDaysToDateString(sourceDate, 1)
      : (params.targetDate ?? addDaysToDateString(sourceDate, 1));

  const [existingLog] = await db
    .select()
    .from(schema.taskLogs)
    .where(
      and(
        eq(schema.taskLogs.taskId, taskId),
        eq(schema.taskLogs.userId, userId),
        eq(schema.taskLogs.date, sourceDate),
      ),
    )
    .limit(1);

  if (!existingLog || existingLog.status === 'pending') {
    await updateTaskLogStatus({
      userId,
      taskId,
      dateStr: sourceDate,
      profile,
      status: action === 'dropped' ? 'skipped' : 'missed',
      missReasonTag: existingLog?.missReasonTag ?? 'no_time',
      auditReason: `EOD rollover: ${action}`,
    });
  }

  await db
    .update(schema.taskLogs)
    .set({ rolloverAction: action })
    .where(
      and(
        eq(schema.taskLogs.taskId, taskId),
        eq(schema.taskLogs.userId, userId),
        eq(schema.taskLogs.date, sourceDate),
      ),
    );

  if (action === 'moved_tomorrow' || action === 'rescheduled') {
    const existingTarget = await db
      .select()
      .from(schema.tasks)
      .where(
        and(
          eq(schema.tasks.userId, userId),
          eq(schema.tasks.scheduledDate, destinationDate),
          eq(schema.tasks.title, sourceTask.title),
        ),
      )
      .orderBy(asc(schema.tasks.createdAt))
      .limit(1);

    if (existingTarget.length === 0) {
      await db.insert(schema.tasks).values({
        userId,
        goalId: sourceTask.goalId,
        milestoneId: sourceTask.milestoneId,
        title: sourceTask.title,
        notes: sourceTask.notes,
        category: sourceTask.category,
        priority: sourceTask.priority,
        estimatedMinutes: sourceTask.estimatedMinutes,
        contributionValue: sourceTask.contributionValue,
        scheduledDate: destinationDate,
        scheduledTime: sourceTask.scheduledTime,
        sortOrder: sourceTask.sortOrder,
      });
    }
  }

  return { ok: true, action, destinationDate: action === 'dropped' ? null : destinationDate };
}
