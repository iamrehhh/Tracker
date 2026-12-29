import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';
import { setTestDb, type AimDatabase } from '@/lib/db';
import { saveNewVisionVersion, getVisionWithHistory } from '@/lib/services/vision-service';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { DayLockedError, getDayPlannerData, updateTaskLogStatus } from '@/lib/services/task-service';
import { executeTaskRollover, getDailyReviewData } from '@/lib/services/review-service';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

describe('Phase 1 end-to-end service integration (PostgreSQL via PGlite)', () => {
  let client: PGlite;
  const userId = '22222222-2222-4222-8222-222222222222';
  let profile: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    client = new PGlite();
    const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial_schema.sql');
    await client.exec(fs.readFileSync(migrationPath, 'utf8'));
    const testDb = drizzle(client, { schema }) as unknown as AimDatabase;
    setTestDb(testDb);

    const [createdUser] = await testDb
      .insert(schema.users)
      .values({
        id: userId,
        email: 'aim-user@example.com',
        name: 'Aim User',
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

    profile = createdUser;
  });

  afterAll(async () => {
    setTestDb(undefined);
    await client.close();
  });

  it('connects Vision -> Yearly Goal -> Daily Task -> Partial/Done Status -> Goal Auto-Progress -> Audit -> EOD Rollover -> Grace Lock', async () => {
    // 1. Vision versioning
    await saveNewVisionVersion(userId, 'First draft vision');
    await saveNewVisionVersion(userId, 'Refined calm focused vision');
    const visionState = await getVisionWithHistory(userId);
    expect(visionState.current?.version).toBe(2);
    expect(visionState.versions).toHaveLength(2);

    // 2. Yearly measurable goal (Read 10 books)
    const db = (await import('@/lib/db')).getDb();
    const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
    const year = Number(todayStr.slice(0, 4));
    const [goal] = await db
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year,
        title: 'Read 10 books',
        category: 'learning',
        type: 'measurable',
        targetValue: '10',
        unit: 'books',
        achievementRule: { mode: 'total', minPercent: 100 },
        deadline: `${year}-12-31`,
      })
      .returning();

    // 3. Create 2 tasks for today linked to the goal
    const [task1, task2] = await db
      .insert(schema.tasks)
      .values([
        {
          userId,
          goalId: goal.id,
          title: 'Finish Book #1',
          category: 'learning',
          priority: 'high',
          estimatedMinutes: 60,
          contributionValue: '1',
          scheduledDate: todayStr,
        },
        {
          userId,
          goalId: goal.id,
          title: 'Read 50% of Book #2',
          category: 'learning',
          priority: 'medium',
          estimatedMinutes: 45,
          contributionValue: '1',
          scheduledDate: todayStr,
        },
      ])
      .returning();

    // 4. Mark task1 done (100%) and task2 partial (50%), then verify goal progress updates automatically
    await updateTaskLogStatus({
      userId,
      taskId: task1.id,
      dateStr: todayStr,
      profile,
      status: 'done',
    });
    await updateTaskLogStatus({
      userId,
      taskId: task2.id,
      dateStr: todayStr,
      profile,
      status: 'partial',
      completionPercent: 50,
    });

    const goalsAfter = await listGoalsWithProgress(userId, profile);
    expect(goalsAfter).toHaveLength(1);
    // 1.0 + 0.5 = 1.5 / 10 => 15%
    expect(goalsAfter[0].progress.actualValue).toBe(1.5);
    expect(goalsAfter[0].progress.progressPercent).toBe(15);

    // 5. Modify task2 within same day -> audit trail created
    await updateTaskLogStatus({
      userId,
      taskId: task2.id,
      dateStr: todayStr,
      profile,
      status: 'missed',
      missReasonTag: 'no_time',
      missReasonNote: 'Late work meeting',
    });

    const dayData = await getDayPlannerData(userId, todayStr, profile);
    expect(dayData.audits.length).toBeGreaterThanOrEqual(1);
    expect(dayData.stats.doneCount).toBe(1);
    expect(dayData.stats.missedCount).toBe(1);

    // 6. EOD Review & explicit rollover of task2 to tomorrow
    const review = await getDailyReviewData(userId, todayStr, profile);
    expect(review.goalChangesToday[0].contributionToday).toBe(1);
    expect(review.needsReasonTasks).toHaveLength(1);
    expect(review.needsReasonTasks[0].missReasonTag).toBe('no_time');

    const tomorrowStr = addDaysToDateString(todayStr, 1);
    const rolloverRes = await executeTaskRollover({
      userId,
      taskId: task2.id,
      sourceDate: todayStr,
      action: 'moved_tomorrow',
      profile,
    });
    expect(rolloverRes.destinationDate).toBe(tomorrowStr);

    const tomorrowTasks = await db
      .select()
      .from(schema.tasks)
      .where(eq(schema.tasks.scheduledDate, tomorrowStr));
    expect(tomorrowTasks).toHaveLength(1);
    expect(tomorrowTasks[0].title).toBe('Read 50% of Book #2');

    // 7. Grace period lock check: editing 5 days ago throws DayLockedError
    const fiveDaysAgo = addDaysToDateString(todayStr, -5);
    await expect(
      updateTaskLogStatus({
        userId,
        taskId: task1.id,
        dateStr: fiveDaysAgo,
        profile,
        status: 'done',
      }),
    ).rejects.toBeInstanceOf(DayLockedError);
  });
});
