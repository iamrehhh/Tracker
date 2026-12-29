import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';
import { setTestDb, type AimDatabase } from '@/lib/db';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import {
  editTaskWithScope,
  getTasksExpandedForRange,
} from '@/lib/services/task-service';
import { getCalendarRangeData } from '@/lib/services/calendar-service';
import { runScheduledDispatch } from '@/lib/services/cron-service';
import { getZonedInstantUtc } from '@/lib/engine/timezone';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

describe('Phase 2 integration: recurrence, calendar, reminders & idempotent cron (PGlite)', () => {
  let client: PGlite;
  const userId = '33333333-3333-4333-8333-333333333333';
  let profile: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    client = new PGlite();
    const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial_schema.sql');
    await client.exec(fs.readFileSync(migrationPath, 'utf8'));
    const testDb = drizzle(client, { schema }) as unknown as AimDatabase;
    setTestDb(testDb);

    const [created] = await testDb
      .insert(schema.users)
      .values({
        id: userId,
        email: 'phase2@example.com',
        name: 'Phase 2 User',
        timezone: 'Asia/Kolkata',
        weekStartsOn: 'monday',
        dayStartsAt: '05:00',
        eodSummaryTime: '21:00',
        gracePeriodHours: 48,
        dailyWorkloadLimitMinutes: 480,
        theme: 'system',
        settings: DEFAULT_USER_SETTINGS,
        onboardingCompleted: true,
      })
      .returning();

    profile = created;
  });

  afterAll(async () => {
    setTestDb(undefined);
    await client.close();
  });

  it('handles recurring task occurrences, "this one" vs "this and future" edits, and goal auto-progress', async () => {
    const db = (await import('@/lib/db')).getDb();

    const [goal] = await db
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year: 2026,
        title: 'Run 100 sessions',
        category: 'health',
        type: 'measurable',
        targetValue: '100',
        unit: 'sessions',
        deadline: '2026-12-31',
      })
      .returning();

    // Daily recurring task starting 2026-12-14
    const [series] = await db
      .insert(schema.tasks)
      .values({
        userId,
        goalId: goal.id,
        title: 'Morning Run',
        category: 'health',
        priority: 'high',
        estimatedMinutes: 40,
        contributionValue: '1',
        scheduledDate: '2026-12-14',
        scheduledTime: '06:30',
        recurrenceRule: 'FREQ=DAILY',
      })
      .returning();

    // Log 2 separate occurrences (Dec 14 & Dec 15) within grace period
    // Set simulated "now" to Dec 16 10:00 IST by checking range directly and using Dec 16
    await db.insert(schema.taskLogs).values([
      {
        taskId: series.id,
        userId,
        date: '2026-12-14',
        status: 'done',
        completionPercent: 100,
        actualMinutes: 40,
      },
      {
        taskId: series.id,
        userId,
        date: '2026-12-15',
        status: 'done',
        completionPercent: 100,
        actualMinutes: 35,
      },
    ]);

    const goalsProgress = await listGoalsWithProgress(userId, profile);
    expect(goalsProgress[0].progress.actualValue).toBe(2);

    // Edit "this one" on Dec 16 -> moves ONLY Dec 16 to Dec 17 with new title
    await editTaskWithScope({
      userId,
      taskId: series.id,
      occurrenceDate: '2026-12-16',
      scope: 'single',
      updates: { title: 'Tempo Run (Special)', scheduledDate: '2026-12-17' },
      profile,
    });

    const expanded = await getTasksExpandedForRange(userId, '2026-12-14', '2026-12-18');
    const dec16Tasks = expanded.filter((t) => t.occurrenceDate === '2026-12-16');
    const dec17Tasks = expanded.filter((t) => t.occurrenceDate === '2026-12-17');

    // Dec 16 excluded from series; Dec 17 has BOTH the series occurrence AND the special moved task
    expect(dec16Tasks).toHaveLength(0);
    expect(dec17Tasks.map((t) => t.task.title)).toContain('Tempo Run (Special)');
    expect(dec17Tasks.map((t) => t.task.title)).toContain('Morning Run');

    // Edit "this and future" from Dec 18 -> preserves Dec 14..17 series and updates Dec 18+
    await editTaskWithScope({
      userId,
      taskId: series.id,
      occurrenceDate: '2026-12-18',
      scope: 'future',
      updates: { title: 'Evening Run' },
      profile,
    });

    const expandedAfterSplit = await getTasksExpandedForRange(userId, '2026-12-15', '2026-12-19');
    expect(
      expandedAfterSplit.find((t) => t.occurrenceDate === '2026-12-15')?.task.title,
    ).toBe('Morning Run');
    expect(
      expandedAfterSplit.find((t) => t.occurrenceDate === '2026-12-18')?.task.title,
    ).toBe('Evening Run');

    // Calendar range produces green heatmap on Dec 15 (100% done)
    const cal = await getCalendarRangeData(userId, '2026-12-14', '2026-12-19', profile);
    expect(cal.daySummaries['2026-12-15'].heatmapColor).toBe('green');
  });

  it('dispatches due reminders, EOD summaries, and auto-missed locks idempotently when run twice', async () => {
    const db = (await import('@/lib/db')).getDb();

    // Past task from 5 days ago (past 48h grace period) with NO log
    const [pastTask] = await db
      .insert(schema.tasks)
      .values({
        userId,
        title: 'Unlogged Past Task',
        category: 'personal',
        priority: 'medium',
        estimatedMinutes: 30,
        contributionValue: '1',
        scheduledDate: '2026-12-10',
      })
      .returning();

    // Due daily recurring reminder at Dec 16 21:00 IST
    const remindAtUtc = getZonedInstantUtc('2026-12-16', '21:00', 'Asia/Kolkata');
    await db.insert(schema.reminders).values({
      userId,
      title: 'Evening check-in',
      remindAt: remindAtUtc,
      recurrenceRule: 'FREQ=DAILY',
      channel: 'both',
      status: 'pending',
    });

    // Run cron at Dec 16 21:05 IST
    const cronNow = getZonedInstantUtc('2026-12-16', '21:05', 'Asia/Kolkata');
    const firstRun = await runScheduledDispatch(cronNow);
    expect(firstRun.remindersDispatched).toBe(1);
    expect(firstRun.eodSummariesDispatched).toBe(1);
    expect(firstRun.tasksAutoMarkedMissed).toBe(1);

    // Run cron a SECOND time 2 minutes later: must be 100% idempotent (0 duplicates!)
    const secondRun = await runScheduledDispatch(new Date(cronNow.getTime() + 120_000));
    expect(secondRun.remindersDispatched).toBe(0);
    expect(secondRun.eodSummariesDispatched).toBe(0);
    expect(secondRun.tasksAutoMarkedMissed).toBe(0);

    // Verify pastTask is now missed & locked
    const [pastLog] = await db
      .select()
      .from(schema.taskLogs)
      .where(eq(schema.taskLogs.taskId, pastTask.id));
    expect(pastLog.status).toBe('missed');
    expect(pastLog.locked).toBe(true);

    // Verify next daily reminder was queued for Dec 17 21:00 IST
    const allReminders = await db
      .select()
      .from(schema.reminders)
      .where(eq(schema.reminders.userId, userId));
    expect(allReminders.filter((r) => r.status === 'pending')).toHaveLength(1);
    expect(allReminders.filter((r) => r.status === 'sent')).toHaveLength(1);
  });
});
