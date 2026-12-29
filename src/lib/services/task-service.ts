import { and, asc, desc, eq, gte, inArray, isNotNull, lte, or } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { computeDailyStats, type DailyStatsResult } from '@/lib/engine/daily-stats';
import {
  addExdateToRule,
  capRuleBeforeDate,
  expandRecurrenceDates,
  matchesRecurrenceDate,
} from '@/lib/engine/recurrence';
import {
  getPlannerDateInTimezone,
  getZonedInstantUtc,
  isDayLocked,
} from '@/lib/engine/timezone';
import type { UserProfile } from '@/lib/auth/session';
import type { GoalCategory, MissReasonTag, Priority, TaskStatus } from '@/types/domain';

export class DayLockedError extends Error {
  constructor(date: string) {
    super(`Day ${date} is locked after the grace period.`);
    this.name = 'DayLockedError';
  }
}

export interface TaskWithLog {
  task: typeof schema.tasks.$inferSelect;
  log: typeof schema.taskLogs.$inferSelect | null;
  goalTitle: string | null;
  milestoneTitle: string | null;
  effectiveStatus: TaskStatus;
  effectiveCompletionPercent: number;
  occurrenceDate: string;
}

export interface DayPlannerData {
  date: string;
  todayDate: string;
  isLocked: boolean;
  isPastDay: boolean;
  tasks: TaskWithLog[];
  stats: DailyStatsResult;
  audits: (typeof schema.taskLogAudits.$inferSelect)[];
}

export async function syncTaskLinkedReminder(params: {
  userId: string;
  task: typeof schema.tasks.$inferSelect;
  profile: Pick<UserProfile, 'timezone' | 'settings'>;
}) {
  const { userId, task, profile } = params;
  const db = getDb();

  // Remove unsent linked reminders for this task first
  await db
    .delete(schema.reminders)
    .where(
      and(
        eq(schema.reminders.userId, userId),
        eq(schema.reminders.linkedTaskId, task.id),
        eq(schema.reminders.status, 'pending'),
      ),
    );

  if (
    task.reminderOffsetMinutes === null ||
    task.reminderOffsetMinutes === undefined ||
    !task.scheduledTime ||
    task.archived
  ) {
    return;
  }

  const scheduledInstant = getZonedInstantUtc(
    task.scheduledDate,
    task.scheduledTime,
    profile.timezone,
  );
  const remindAt = new Date(scheduledInstant.getTime() - task.reminderOffsetMinutes * 60_000);

  const channel =
    profile.settings.pushReminders && profile.settings.emailReminders
      ? 'both'
      : profile.settings.pushReminders
        ? 'push'
        : 'email';

  await db.insert(schema.reminders).values({
    userId,
    title: `${task.title}${task.reminderOffsetMinutes > 0 ? ` (in ${task.reminderOffsetMinutes}m)` : ''}`,
    remindAt,
    recurrenceRule: task.recurrenceRule,
    channel,
    linkedTaskId: task.id,
    status: 'pending',
  });
}

async function fetchCandidateTasksForDateRange(
  userId: string,
  endDate: string,
  startDate: string,
) {
  const db = getDb();
  return db
    .select()
    .from(schema.tasks)
    .where(
      and(
        eq(schema.tasks.userId, userId),
        eq(schema.tasks.archived, false),
        or(
          and(
            gte(schema.tasks.scheduledDate, startDate),
            lte(schema.tasks.scheduledDate, endDate),
          ),
          and(isNotNull(schema.tasks.recurrenceRule), lte(schema.tasks.scheduledDate, endDate)),
        ),
      ),
    )
    .orderBy(asc(schema.tasks.sortOrder), asc(schema.tasks.createdAt));
}

export async function getTasksExpandedForRange(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<TaskWithLog[]> {
  const db = getDb();
  const candidates = await fetchCandidateTasksForDateRange(userId, endDate, startDate);

  const occurrences: { task: typeof schema.tasks.$inferSelect; occurrenceDate: string }[] = [];
  for (const task of candidates) {
    if (!task.recurrenceRule) {
      if (task.scheduledDate >= startDate && task.scheduledDate <= endDate) {
        occurrences.push({ task, occurrenceDate: task.scheduledDate });
      }
    } else {
      const dates = expandRecurrenceDates(
        task.recurrenceRule,
        task.scheduledDate,
        startDate,
        endDate,
      );
      for (const d of dates) {
        occurrences.push({ task, occurrenceDate: d });
      }
    }
  }

  if (occurrences.length === 0) return [];

  const taskIds = Array.from(new Set(occurrences.map((o) => o.task.id)));
  const goalIds = Array.from(
    new Set(occurrences.map((o) => o.task.goalId).filter((id): id is string => Boolean(id))),
  );
  const milestoneIds = Array.from(
    new Set(occurrences.map((o) => o.task.milestoneId).filter((id): id is string => Boolean(id))),
  );

  const [logs, goals, milestoneRows] = await Promise.all([
    db
      .select()
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.userId, userId),
          gte(schema.taskLogs.date, startDate),
          lte(schema.taskLogs.date, endDate),
          inArray(schema.taskLogs.taskId, taskIds),
        ),
      ),
    goalIds.length > 0
      ? db
          .select({ id: schema.yearlyGoals.id, title: schema.yearlyGoals.title })
          .from(schema.yearlyGoals)
          .where(and(eq(schema.yearlyGoals.userId, userId), inArray(schema.yearlyGoals.id, goalIds)))
      : Promise.resolve([]),
    milestoneIds.length > 0
      ? db
          .select({ id: schema.milestones.id, title: schema.milestones.title })
          .from(schema.milestones)
          .where(
            and(eq(schema.milestones.userId, userId), inArray(schema.milestones.id, milestoneIds)),
          )
      : Promise.resolve([]),
  ]);

  const logByKey = new Map(logs.map((l) => [`${l.taskId}:${l.date}`, l]));
  const goalTitleMap = new Map(goals.map((g) => [g.id, g.title]));
  const milestoneTitleMap = new Map(milestoneRows.map((m) => [m.id, m.title]));

  return occurrences.map(({ task, occurrenceDate }) => {
    const log = logByKey.get(`${task.id}:${occurrenceDate}`) ?? null;
    const effectiveStatus: TaskStatus = log?.status ?? 'pending';
    const effectiveCompletionPercent =
      effectiveStatus === 'done'
        ? 100
        : effectiveStatus === 'partial'
          ? (log?.completionPercent ?? 50)
          : 0;

    return {
      task,
      log,
      goalTitle: task.goalId ? (goalTitleMap.get(task.goalId) ?? null) : null,
      milestoneTitle: task.milestoneId ? (milestoneTitleMap.get(task.milestoneId) ?? null) : null,
      effectiveStatus,
      effectiveCompletionPercent,
      occurrenceDate,
    };
  });
}

export async function getDayPlannerData(
  userId: string,
  dateStr: string,
  profile: UserProfile,
): Promise<DayPlannerData> {
  const db = getDb();
  const now = new Date();
  const todayDate = getPlannerDateInTimezone(now, profile.timezone, profile.dayStartsAt);
  const locked = isDayLocked(
    dateStr,
    now,
    profile.timezone,
    profile.gracePeriodHours,
    profile.dayStartsAt,
  );

  const enriched = await getTasksExpandedForRange(userId, dateStr, dateStr);
  const logIds = enriched
    .map((item) => item.log?.id)
    .filter((id): id is string => Boolean(id));

  const audits =
    logIds.length > 0
      ? await db
          .select()
          .from(schema.taskLogAudits)
          .where(
            and(
              eq(schema.taskLogAudits.userId, userId),
              inArray(schema.taskLogAudits.taskLogId, logIds),
            ),
          )
          .orderBy(desc(schema.taskLogAudits.changedAt))
      : [];

  const stats = computeDailyStats(
    enriched.map((item) => ({
      status: item.effectiveStatus,
      completionPercent: item.effectiveCompletionPercent,
      estimatedMinutes: item.task.estimatedMinutes,
      actualMinutes: item.log?.actualMinutes ?? 0,
    })),
    profile.dailyWorkloadLimitMinutes,
  );

  return {
    date: dateStr,
    todayDate,
    isLocked: locked,
    isPastDay: dateStr < todayDate,
    tasks: enriched,
    stats,
    audits,
  };
}

export async function updateTaskLogStatus(params: {
  userId: string;
  taskId: string;
  dateStr: string;
  profile: UserProfile;
  status: TaskStatus;
  completionPercent?: number;
  actualMinutes?: number;
  missReasonTag?: MissReasonTag | null;
  missReasonNote?: string | null;
  auditReason?: string;
}) {
  const { userId, taskId, dateStr, profile, status } = params;
  const now = new Date();

  if (isDayLocked(dateStr, now, profile.timezone, profile.gracePeriodHours, profile.dayStartsAt)) {
    throw new DayLockedError(dateStr);
  }

  const db = getDb();
  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)))
    .limit(1);

  if (!task) {
    throw new Error('Task not found');
  }

  if (task.recurrenceRule && !matchesRecurrenceDate(task.recurrenceRule, task.scheduledDate, dateStr)) {
    throw new Error(`Date ${dateStr} is not an active occurrence of this recurring task`);
  }

  const normalizedPercent =
    status === 'done'
      ? 100
      : status === 'partial'
        ? Math.min(99, Math.max(1, params.completionPercent ?? 50))
        : 0;

  const todayDate = getPlannerDateInTimezone(now, profile.timezone, profile.dayStartsAt);
  const isPastDayEdit = dateStr < todayDate;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.taskId, taskId),
          eq(schema.taskLogs.userId, userId),
          eq(schema.taskLogs.date, dateStr),
        ),
      )
      .limit(1);

    const nextActualMinutes =
      params.actualMinutes !== undefined
        ? Math.max(0, params.actualMinutes)
        : (existing?.actualMinutes ?? (status === 'done' ? task.estimatedMinutes : 0));

    const nextMissTag =
      status === 'missed' || status === 'partial'
        ? (params.missReasonTag !== undefined ? params.missReasonTag : (existing?.missReasonTag ?? null))
        : null;

    const nextMissNote =
      status === 'missed' || status === 'partial'
        ? (params.missReasonNote !== undefined ? params.missReasonNote : (existing?.missReasonNote ?? null))
        : null;

    const completedAt = status === 'done' ? (existing?.completedAt ?? now) : null;

    let savedLog: typeof schema.taskLogs.$inferSelect;

    if (existing) {
      const [updated] = await tx
        .update(schema.taskLogs)
        .set({
          status,
          completionPercent: normalizedPercent,
          actualMinutes: nextActualMinutes,
          completedAt,
          missReasonTag: nextMissTag,
          missReasonNote: nextMissNote,
        })
        .where(eq(schema.taskLogs.id, existing.id))
        .returning();
      savedLog = updated;
    } else {
      const [inserted] = await tx
        .insert(schema.taskLogs)
        .values({
          taskId,
          userId,
          date: dateStr,
          status,
          completionPercent: normalizedPercent,
          actualMinutes: nextActualMinutes,
          completedAt,
          missReasonTag: nextMissTag,
          missReasonNote: nextMissNote,
        })
        .returning();
      savedLog = inserted;
    }

    if (existing || isPastDayEdit) {
      await tx.insert(schema.taskLogAudits).values({
        taskLogId: savedLog.id,
        userId,
        changedBy: userId,
        previousState: existing
          ? {
              status: existing.status,
              completionPercent: existing.completionPercent,
              actualMinutes: existing.actualMinutes,
              missReasonTag: existing.missReasonTag,
              missReasonNote: existing.missReasonNote,
            }
          : { status: 'pending', completionPercent: 0, actualMinutes: 0 },
        newState: {
          status: savedLog.status,
          completionPercent: savedLog.completionPercent,
          actualMinutes: savedLog.actualMinutes,
          missReasonTag: savedLog.missReasonTag,
          missReasonNote: savedLog.missReasonNote,
        },
        reason: params.auditReason ?? (isPastDayEdit ? 'Grace period edit' : 'Status update'),
      });
    }

    return savedLog;
  });
}

export interface EditTaskInput {
  title?: string;
  notes?: string | null;
  category?: GoalCategory;
  priority?: Priority;
  estimatedMinutes?: number;
  contributionValue?: number;
  goalId?: string | null;
  milestoneId?: string | null;
  scheduledDate?: string;
  scheduledTime?: string | null;
  recurrenceRule?: string | null;
  reminderOffsetMinutes?: number | null;
}

/**
 * Edits a task with explicit recurring scope handling ("this one" vs "this and future").
 */
export async function editTaskWithScope(params: {
  userId: string;
  taskId: string;
  occurrenceDate?: string;
  scope?: 'single' | 'future';
  updates: EditTaskInput;
  profile: UserProfile;
}) {
  const { userId, taskId, occurrenceDate, scope = 'single', updates, profile } = params;
  const db = getDb();

  const [existing] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)))
    .limit(1);

  if (!existing) {
    return null;
  }

  // Non-recurring task or editing from series start with 'future'
  if (!existing.recurrenceRule || (scope === 'future' && (!occurrenceDate || occurrenceDate <= existing.scheduledDate))) {
    const [updated] = await db
      .update(schema.tasks)
      .set({
        ...(updates.title !== undefined && { title: updates.title }),
        ...(updates.notes !== undefined && { notes: updates.notes }),
        ...(updates.category !== undefined && { category: updates.category }),
        ...(updates.priority !== undefined && { priority: updates.priority }),
        ...(updates.estimatedMinutes !== undefined && { estimatedMinutes: updates.estimatedMinutes }),
        ...(updates.contributionValue !== undefined && {
          contributionValue: String(updates.contributionValue),
        }),
        ...(updates.goalId !== undefined && { goalId: updates.goalId }),
        ...(updates.milestoneId !== undefined && { milestoneId: updates.milestoneId }),
        ...(updates.scheduledDate !== undefined && { scheduledDate: updates.scheduledDate }),
        ...(updates.scheduledTime !== undefined && { scheduledTime: updates.scheduledTime }),
        ...(updates.recurrenceRule !== undefined && { recurrenceRule: updates.recurrenceRule }),
        ...(updates.reminderOffsetMinutes !== undefined && {
          reminderOffsetMinutes: updates.reminderOffsetMinutes,
        }),
      })
      .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)))
      .returning();

    await syncTaskLinkedReminder({ userId, task: updated, profile });
    return updated;
  }

  const targetOccurrence = occurrenceDate ?? existing.scheduledDate;

  if (scope === 'single') {
    // Exclude occurrenceDate from series and create a standalone exception row
    const updatedRule = addExdateToRule(existing.recurrenceRule, targetOccurrence);
    return db.transaction(async (tx) => {
      await tx
        .update(schema.tasks)
        .set({ recurrenceRule: updatedRule })
        .where(eq(schema.tasks.id, existing.id));

      const [exceptionTask] = await tx
        .insert(schema.tasks)
        .values({
          userId,
          goalId: updates.goalId !== undefined ? updates.goalId : existing.goalId,
          milestoneId:
            updates.milestoneId !== undefined ? updates.milestoneId : existing.milestoneId,
          title: updates.title ?? existing.title,
          notes: updates.notes !== undefined ? updates.notes : existing.notes,
          category: updates.category ?? existing.category,
          priority: updates.priority ?? existing.priority,
          estimatedMinutes: updates.estimatedMinutes ?? existing.estimatedMinutes,
          contributionValue:
            updates.contributionValue !== undefined
              ? String(updates.contributionValue)
              : existing.contributionValue,
          scheduledDate: updates.scheduledDate ?? targetOccurrence,
          scheduledTime:
            updates.scheduledTime !== undefined ? updates.scheduledTime : existing.scheduledTime,
          recurrenceRule: null,
          recurrenceSeriesId: existing.recurrenceSeriesId ?? existing.id,
          recurrenceParentId: existing.id,
          reminderOffsetMinutes:
            updates.reminderOffsetMinutes !== undefined
              ? updates.reminderOffsetMinutes
              : existing.reminderOffsetMinutes,
          sortOrder: existing.sortOrder,
        })
        .returning();

      return exceptionTask;
    });
  }

  // scope === 'future' and targetOccurrence > existing.scheduledDate: split series
  const cappedRule = capRuleBeforeDate(existing.recurrenceRule, targetOccurrence);
  return db.transaction(async (tx) => {
    await tx
      .update(schema.tasks)
      .set({ recurrenceRule: cappedRule })
      .where(eq(schema.tasks.id, existing.id));

    const [newSeries] = await tx
      .insert(schema.tasks)
      .values({
        userId,
        goalId: updates.goalId !== undefined ? updates.goalId : existing.goalId,
        milestoneId: updates.milestoneId !== undefined ? updates.milestoneId : existing.milestoneId,
        title: updates.title ?? existing.title,
        notes: updates.notes !== undefined ? updates.notes : existing.notes,
        category: updates.category ?? existing.category,
        priority: updates.priority ?? existing.priority,
        estimatedMinutes: updates.estimatedMinutes ?? existing.estimatedMinutes,
        contributionValue:
          updates.contributionValue !== undefined
            ? String(updates.contributionValue)
            : existing.contributionValue,
        scheduledDate: updates.scheduledDate ?? targetOccurrence,
        scheduledTime:
          updates.scheduledTime !== undefined ? updates.scheduledTime : existing.scheduledTime,
        recurrenceRule:
          updates.recurrenceRule !== undefined ? updates.recurrenceRule : existing.recurrenceRule,
        recurrenceSeriesId: existing.recurrenceSeriesId ?? existing.id,
        recurrenceParentId: existing.id,
        reminderOffsetMinutes:
          updates.reminderOffsetMinutes !== undefined
            ? updates.reminderOffsetMinutes
            : existing.reminderOffsetMinutes,
        sortOrder: existing.sortOrder,
      })
      .returning();

    return newSeries;
  });
}

export async function deleteTaskWithScope(params: {
  userId: string;
  taskId: string;
  occurrenceDate?: string;
  scope?: 'single' | 'future' | 'all';
}) {
  const { userId, taskId, occurrenceDate, scope = 'all' } = params;
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)))
    .limit(1);

  if (!existing) return false;

  if (!existing.recurrenceRule || scope === 'all' || !occurrenceDate) {
    await db
      .delete(schema.tasks)
      .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)));
    return true;
  }

  if (scope === 'single') {
    const updatedRule = addExdateToRule(existing.recurrenceRule, occurrenceDate);
    await db
      .update(schema.tasks)
      .set({ recurrenceRule: updatedRule })
      .where(eq(schema.tasks.id, existing.id));
    return true;
  }

  // scope === 'future'
  if (occurrenceDate <= existing.scheduledDate) {
    await db
      .delete(schema.tasks)
      .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.userId, userId)));
  } else {
    const cappedRule = capRuleBeforeDate(existing.recurrenceRule, occurrenceDate);
    await db
      .update(schema.tasks)
      .set({ recurrenceRule: cappedRule })
      .where(eq(schema.tasks.id, existing.id));
  }
  return true;
}
