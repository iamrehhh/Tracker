import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';
import { setTestDb, type AimDatabase } from '@/lib/db';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getAnalyticsDashboardData } from '@/lib/services/analytics-service';
import { getGamificationSummary } from '@/lib/services/gamification-service';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { getHabitsDashboardData } from '@/lib/services/habit-service';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

describe('Phase 4 integration: Habits -> Goal Progress, Analytics & Gamification (PGlite)', () => {
  let client: PGlite;
  const userId = '55555555-5555-4555-8555-555555555555';
  let profile: typeof schema.users.$inferSelect;
  let todayStr: string;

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
        email: 'phase4@example.com',
        name: 'Phase 4 User',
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
    todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  });

  afterAll(async () => {
    setTestDb(undefined);
    await client.close();
  });

  it('links habit logs to yearly goal progress, calculates analytics, and unlocks streak badge', async () => {
    const db = (await import('@/lib/db')).getDb();
    const year = Number(todayStr.slice(0, 4));

    const [goal] = await db
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year,
        title: 'Meditate 100 days',
        category: 'health',
        type: 'habit',
        targetValue: '100',
        unit: 'days',
        deadline: `${year}-12-31`,
      })
      .returning();

    const startDate = addDaysToDateString(todayStr, -6);
    const [habit] = await db
      .insert(schema.habits)
      .values({
        userId,
        goalId: goal.id,
        title: 'Morning Meditation',
        scheduleType: 'daily',
        targetPerPeriod: 1,
        startDate,
      })
      .returning();

    const [task] = await db
      .insert(schema.tasks)
      .values({
        userId,
        goalId: goal.id,
        title: 'Daily task',
        category: 'health',
        priority: 'medium',
        estimatedMinutes: 20,
        contributionValue: '1',
        scheduledDate: todayStr,
      })
      .returning();

    // Log 7 consecutive days of habit + task logs
    for (let i = 0; i < 7; i += 1) {
      const d = addDaysToDateString(startDate, i);
      await db.insert(schema.habitLogs).values({
        habitId: habit.id,
        userId,
        date: d,
        done: true,
      });
      await db.insert(schema.taskLogs).values({
        taskId: task.id,
        userId,
        date: d,
        status: 'done',
        completionPercent: 100,
        actualMinutes: 20,
      });
    }

    await db.insert(schema.journalEntries).values({
      userId,
      date: todayStr,
      contentJson: { type: 'doc', content: [] },
      contentText: 'Feeling steady.',
      mood: 5,
      tags: [],
    });

    // 1. Habit Dashboard
    const habitsDash = await getHabitsDashboardData(userId, profile);
    expect(habitsDash.habits).toHaveLength(1);
    expect(habitsDash.habits[0].streaks.currentStreak).toBe(7);

    // 2. Goal auto-progress reflects 7 habit logs + 7 task logs = 14 / 100
    const goals = await listGoalsWithProgress(userId, profile);
    expect(goals[0].progress.actualValue).toBe(14);

    // 3. Analytics & Mood correlation
    const analytics = await getAnalyticsDashboardData(userId, profile, { range: '30d' });
    expect(analytics.overall.completionPercent).toBe(100);
    expect(analytics.moodCorrelation).toHaveLength(1);
    expect(analytics.moodCorrelation[0].mood).toBe(5);

    // 4. Gamification unlocks streak_7 badge and hides when disabled
    const gam = await getGamificationSummary(userId, profile);
    expect(gam.enabled).toBe(true);
    expect(gam.earnedBadges.map((b) => b.type)).toContain('streak_7');

    const disabledGam = await getGamificationSummary(userId, {
      ...profile,
      settings: { ...profile.settings, gamificationEnabled: false },
    });
    expect(disabledGam.enabled).toBe(false);
    expect(disabledGam.earnedBadges).toHaveLength(0);
  });
});
