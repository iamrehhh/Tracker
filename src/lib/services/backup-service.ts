import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import {
  achievementRuleSchema,
  GOAL_CATEGORIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  MILESTONE_PERIODS,
  MILESTONE_STATUSES,
  MISS_REASON_TAGS,
  PRIORITIES,
  ROLLOVER_ACTIONS,
  TASK_STATUSES,
} from '@/types/domain';

export const jsonBackupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  lifeVisions: z
    .array(
      z.object({
        text: z.string(),
        version: z.number().int().min(1),
        isCurrent: z.boolean(),
      }),
    )
    .default([]),
  yearlyGoals: z
    .array(
      z.object({
        id: z.string().uuid(),
        year: z.number().int(),
        title: z.string(),
        description: z.string().nullable().optional(),
        category: z.enum(GOAL_CATEGORIES),
        type: z.enum(GOAL_TYPES),
        targetValue: z.string(),
        unit: z.string().nullable().optional(),
        achievementRule: achievementRuleSchema.optional(),
        deadline: z.string(),
        status: z.enum(GOAL_STATUSES),
        dropReason: z.string().nullable().optional(),
        priority: z.enum(PRIORITIES),
        archived: z.boolean().default(false),
      }),
    )
    .default([]),
  milestones: z
    .array(
      z.object({
        id: z.string().uuid(),
        goalId: z.string().uuid(),
        title: z.string(),
        period: z.enum(MILESTONE_PERIODS),
        startDate: z.string(),
        endDate: z.string(),
        targetValue: z.string().nullable().optional(),
        weight: z.string(),
        status: z.enum(MILESTONE_STATUSES),
        checkInNote: z.string().nullable().optional(),
        sortOrder: z.number().int().default(0),
      }),
    )
    .default([]),
  tasks: z
    .array(
      z.object({
        id: z.string().uuid(),
        goalId: z.string().uuid().nullable().optional(),
        milestoneId: z.string().uuid().nullable().optional(),
        title: z.string(),
        notes: z.string().nullable().optional(),
        category: z.enum(GOAL_CATEGORIES),
        priority: z.enum(PRIORITIES),
        estimatedMinutes: z.number().int(),
        contributionValue: z.string(),
        scheduledDate: z.string(),
        scheduledTime: z.string().nullable().optional(),
        recurrenceRule: z.string().nullable().optional(),
        sortOrder: z.number().int().default(0),
        archived: z.boolean().default(false),
      }),
    )
    .default([]),
  taskLogs: z
    .array(
      z.object({
        taskId: z.string().uuid(),
        date: z.string(),
        status: z.enum(TASK_STATUSES),
        completionPercent: z.number().int().min(0).max(100),
        actualMinutes: z.number().int().min(0),
        missReasonTag: z.enum(MISS_REASON_TAGS).nullable().optional(),
        missReasonNote: z.string().nullable().optional(),
        rolloverAction: z.enum(ROLLOVER_ACTIONS).default('none'),
      }),
    )
    .default([]),
  inboxItems: z
    .array(
      z.object({
        text: z.string(),
        dueDate: z.string().nullable().optional(),
        done: z.boolean(),
      }),
    )
    .default([]),
  habits: z
    .array(
      z.object({
        id: z.string().uuid(),
        goalId: z.string().uuid().nullable().optional(),
        title: z.string(),
        scheduleType: z.enum(['daily', 'weekdays', 'times_per_week']),
        weekdays: z.array(z.number().int()).nullable().optional(),
        targetPerPeriod: z.number().int(),
        startDate: z.string(),
        archived: z.boolean().default(false),
      }),
    )
    .default([]),
  habitLogs: z
    .array(
      z.object({
        habitId: z.string().uuid(),
        date: z.string(),
        done: z.boolean(),
        note: z.string().nullable().optional(),
      }),
    )
    .default([]),
  journalEntries: z
    .array(
      z.object({
        date: z.string(),
        contentJson: z.record(z.string(), z.unknown()),
        contentText: z.string().nullable().optional(),
        mood: z.number().int().min(1).max(5).nullable().optional(),
        tags: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});

export async function exportAllUserDataJson(userId: string) {
  const db = getDb();
  const [
    lifeVisions,
    yearlyGoals,
    milestones,
    tasks,
    taskLogs,
    inboxItems,
    habits,
    habitLogs,
    reminders,
    journalEntries,
    reviews,
    focusSessions,
    achievements,
  ] = await Promise.all([
    db.select().from(schema.lifeVisions).where(eq(schema.lifeVisions.userId, userId)),
    db.select().from(schema.yearlyGoals).where(eq(schema.yearlyGoals.userId, userId)),
    db.select().from(schema.milestones).where(eq(schema.milestones.userId, userId)),
    db.select().from(schema.tasks).where(eq(schema.tasks.userId, userId)),
    db.select().from(schema.taskLogs).where(eq(schema.taskLogs.userId, userId)),
    db.select().from(schema.inboxItems).where(eq(schema.inboxItems.userId, userId)),
    db.select().from(schema.habits).where(eq(schema.habits.userId, userId)),
    db.select().from(schema.habitLogs).where(eq(schema.habitLogs.userId, userId)),
    db.select().from(schema.reminders).where(eq(schema.reminders.userId, userId)),
    db.select().from(schema.journalEntries).where(eq(schema.journalEntries.userId, userId)),
    db.select().from(schema.reviews).where(eq(schema.reviews.userId, userId)),
    db.select().from(schema.focusSessions).where(eq(schema.focusSessions.userId, userId)),
    db.select().from(schema.achievements).where(eq(schema.achievements.userId, userId)),
  ]);

  return {
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    lifeVisions,
    yearlyGoals,
    milestones,
    tasks,
    taskLogs,
    inboxItems,
    habits,
    habitLogs,
    reminders,
    journalEntries,
    reviews,
    focusSessions,
    achievements,
  };
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportTasksAndLogsCsv(userId: string): Promise<string> {
  const db = getDb();
  const [tasks, logs, goals] = await Promise.all([
    db.select().from(schema.tasks).where(eq(schema.tasks.userId, userId)),
    db.select().from(schema.taskLogs).where(eq(schema.taskLogs.userId, userId)),
    db.select().from(schema.yearlyGoals).where(eq(schema.yearlyGoals.userId, userId)),
  ]);

  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const goalMap = new Map(goals.map((g) => [g.id, g.title]));

  const header = [
    'date',
    'task_title',
    'category',
    'priority',
    'status',
    'completion_percent',
    'estimated_minutes',
    'actual_minutes',
    'miss_reason_tag',
    'miss_reason_note',
    'goal_title',
  ].join(',');

  const rows: string[] = [header];

  for (const log of logs) {
    const t = taskMap.get(log.taskId);
    if (!t) continue;
    rows.push(
      [
        log.date,
        t.title,
        t.category,
        t.priority,
        log.status,
        log.completionPercent,
        t.estimatedMinutes,
        log.actualMinutes,
        log.missReasonTag ?? '',
        log.missReasonNote ?? '',
        t.goalId ? (goalMap.get(t.goalId) ?? '') : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return rows.join('\n');
}

/**
 * Imports a validated Go Tracky JSON backup scoped strictly to `userId` with fresh remapped UUIDs.
 */
export async function importUserBackupJson(
  userId: string,
  payload: z.infer<typeof jsonBackupSchema>,
) {
  const db = getDb();
  const goalIdMap = new Map<string, string>();
  const milestoneIdMap = new Map<string, string>();
  const taskIdMap = new Map<string, string>();
  const habitIdMap = new Map<string, string>();

  const importedCounts = {
    goals: 0,
    tasks: 0,
    taskLogs: 0,
    habits: 0,
    journalEntries: 0,
  };

  await db.transaction(async (tx) => {
    for (const v of payload.lifeVisions) {
      await tx.insert(schema.lifeVisions).values({
        userId,
        text: v.text,
        version: v.version,
        isCurrent: false,
      });
    }

    for (const g of payload.yearlyGoals) {
      const newId = crypto.randomUUID();
      goalIdMap.set(g.id, newId);
      await tx.insert(schema.yearlyGoals).values({
        id: newId,
        userId,
        year: g.year,
        title: g.title,
        description: g.description ?? null,
        category: g.category,
        type: g.type,
        targetValue: g.targetValue,
        unit: g.unit ?? null,
        achievementRule: g.achievementRule ?? { mode: 'total', minPercent: 100 },
        deadline: g.deadline,
        status: g.status,
        dropReason: g.dropReason ?? null,
        priority: g.priority,
        archived: g.archived,
      });
      importedCounts.goals += 1;
    }

    for (const m of payload.milestones) {
      const mappedGoalId = goalIdMap.get(m.goalId);
      if (!mappedGoalId) continue;
      const newId = crypto.randomUUID();
      milestoneIdMap.set(m.id, newId);
      await tx.insert(schema.milestones).values({
        id: newId,
        goalId: mappedGoalId,
        userId,
        title: m.title,
        period: m.period,
        startDate: m.startDate,
        endDate: m.endDate,
        targetValue: m.targetValue ?? null,
        weight: m.weight,
        status: m.status,
        checkInNote: m.checkInNote ?? null,
        sortOrder: m.sortOrder,
      });
    }

    for (const t of payload.tasks) {
      const newId = crypto.randomUUID();
      taskIdMap.set(t.id, newId);
      await tx.insert(schema.tasks).values({
        id: newId,
        userId,
        goalId: t.goalId ? (goalIdMap.get(t.goalId) ?? null) : null,
        milestoneId: t.milestoneId ? (milestoneIdMap.get(t.milestoneId) ?? null) : null,
        title: t.title,
        notes: t.notes ?? null,
        category: t.category,
        priority: t.priority,
        estimatedMinutes: t.estimatedMinutes,
        contributionValue: t.contributionValue,
        scheduledDate: t.scheduledDate,
        scheduledTime: t.scheduledTime ?? null,
        recurrenceRule: t.recurrenceRule ?? null,
        sortOrder: t.sortOrder,
        archived: t.archived,
      });
      importedCounts.tasks += 1;
    }

    for (const l of payload.taskLogs) {
      const mappedTaskId = taskIdMap.get(l.taskId);
      if (!mappedTaskId) continue;
      await tx
        .insert(schema.taskLogs)
        .values({
          taskId: mappedTaskId,
          userId,
          date: l.date,
          status: l.status,
          completionPercent: l.completionPercent,
          actualMinutes: l.actualMinutes,
          missReasonTag: l.missReasonTag ?? null,
          missReasonNote: l.missReasonNote ?? null,
          rolloverAction: l.rolloverAction,
        })
        .onConflictDoNothing();
      importedCounts.taskLogs += 1;
    }

    for (const i of payload.inboxItems) {
      await tx.insert(schema.inboxItems).values({
        userId,
        text: i.text,
        dueDate: i.dueDate ?? null,
        done: i.done,
      });
    }

    for (const h of payload.habits) {
      const newId = crypto.randomUUID();
      habitIdMap.set(h.id, newId);
      await tx.insert(schema.habits).values({
        id: newId,
        userId,
        goalId: h.goalId ? (goalIdMap.get(h.goalId) ?? null) : null,
        title: h.title,
        scheduleType: h.scheduleType,
        weekdays: h.weekdays ?? null,
        targetPerPeriod: h.targetPerPeriod,
        startDate: h.startDate,
        archived: h.archived,
      });
      importedCounts.habits += 1;
    }

    for (const hl of payload.habitLogs) {
      const mappedHabitId = habitIdMap.get(hl.habitId);
      if (!mappedHabitId) continue;
      await tx
        .insert(schema.habitLogs)
        .values({
          habitId: mappedHabitId,
          userId,
          date: hl.date,
          done: hl.done,
          note: hl.note ?? null,
        })
        .onConflictDoNothing();
    }

    for (const j of payload.journalEntries) {
      await tx
        .insert(schema.journalEntries)
        .values({
          userId,
          date: j.date,
          contentJson: j.contentJson,
          contentText: j.contentText ?? null,
          mood: j.mood ?? null,
          tags: j.tags,
        })
        .onConflictDoNothing();
      importedCounts.journalEntries += 1;
    }
  });

  return importedCounts;
}
