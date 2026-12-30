import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import type { UserProfile } from '@/lib/auth/session';

/**
 * Optional demo data loader for testing ("Load demo data" button in Settings).
 * Never auto-loaded on user creation.
 */
export async function loadDemoDataForUser(userId: string, profile: UserProfile) {
  const db = getDb();
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const yesterdayStr = addDaysToDateString(todayStr, -1);
  const currentYear = Number(todayStr.slice(0, 4));

  await db.transaction(async (tx) => {
    // 1. Life Vision (if none exists)
    const existingVisions = await tx
      .select()
      .from(schema.lifeVisions)
      .where(eq(schema.lifeVisions.userId, userId))
      .limit(1);

    if (existingVisions.length === 0) {
      await tx.insert(schema.lifeVisions).values({
        userId,
        text: 'Build meaningful software, stay physically strong, read deeply, and invest calm, focused energy into family and craft.',
        version: 1,
        isCurrent: true,
      });
    }

    // 2. Three yearly goals (measurable, habit, milestone)
    const [booksGoal] = await tx
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year: currentYear,
        title: 'Read 24 books',
        description: 'Mix of engineering, biographies, and philosophy.',
        category: 'learning',
        type: 'measurable',
        targetValue: '24',
        unit: 'books',
        achievementRule: { mode: 'total', minPercent: 100 },
        deadline: `${currentYear}-12-31`,
        priority: 'medium',
      })
      .returning();

    const [gymGoal] = await tx
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year: currentYear,
        title: 'Strength training 4x/week',
        description: 'Consistent resistance workouts all year.',
        category: 'health',
        type: 'habit',
        targetValue: '200',
        unit: 'sessions',
        achievementRule: { mode: 'weekly_quota', sessionsPerWeek: 4, minPercent: 90 },
        deadline: `${currentYear}-12-31`,
        priority: 'high',
      })
      .returning();

    const [launchGoal] = await tx
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year: currentYear,
        title: 'Launch personal Go Tracky product',
        description: 'Ship MVP and use it daily.',
        category: 'career',
        type: 'milestone',
        targetValue: '100',
        unit: '%',
        achievementRule: { mode: 'milestone_weight', minPercent: 100 },
        deadline: `${currentYear}-12-31`,
        priority: 'high',
      })
      .returning();

    // Milestones for launchGoal
    const [m1] = await tx
      .insert(schema.milestones)
      .values([
        {
          goalId: launchGoal.id,
          userId,
          title: 'Design database & calculation engine',
          period: 'month',
          startDate: `${currentYear}-11-01`,
          endDate: `${currentYear}-11-30`,
          weight: '1',
          status: 'completed',
          completedAt: new Date(),
          sortOrder: 0,
        },
        {
          goalId: launchGoal.id,
          userId,
          title: 'Build daily planner & EOD review',
          period: 'month',
          startDate: `${currentYear}-12-01`,
          endDate: `${currentYear}-12-31`,
          weight: '2',
          status: 'in_progress',
          sortOrder: 1,
        },
      ])
      .returning();

    // Tasks for yesterday & today
    const [yesterdayGym, todayGym, todayRead, todayBuild] = await tx
      .insert(schema.tasks)
      .values([
        {
          userId,
          goalId: gymGoal.id,
          title: 'Upper body strength session',
          category: 'health',
          priority: 'high',
          estimatedMinutes: 60,
          contributionValue: '1',
          scheduledDate: yesterdayStr,
          scheduledTime: '07:30',
          sortOrder: 0,
        },
        {
          userId,
          goalId: gymGoal.id,
          title: 'Leg day + mobility',
          category: 'health',
          priority: 'high',
          estimatedMinutes: 60,
          contributionValue: '1',
          scheduledDate: todayStr,
          scheduledTime: '07:30',
          sortOrder: 0,
        },
        {
          userId,
          goalId: booksGoal.id,
          title: 'Finish Designing Data-Intensive Applications',
          category: 'learning',
          priority: 'medium',
          estimatedMinutes: 45,
          contributionValue: '1',
          scheduledDate: todayStr,
          scheduledTime: '20:00',
          sortOrder: 1,
        },
        {
          userId,
          goalId: launchGoal.id,
          milestoneId: m1.id,
          title: 'Write EOD review flow & test calculations',
          category: 'career',
          priority: 'high',
          estimatedMinutes: 90,
          contributionValue: '1',
          scheduledDate: todayStr,
          scheduledTime: '10:00',
          sortOrder: 2,
        },
      ])
      .returning();

    await tx.insert(schema.taskLogs).values([
      {
        taskId: yesterdayGym.id,
        userId,
        date: yesterdayStr,
        status: 'done',
        completionPercent: 100,
        actualMinutes: 58,
        completedAt: new Date(),
      },
      {
        taskId: todayGym.id,
        userId,
        date: todayStr,
        status: 'done',
        completionPercent: 100,
        actualMinutes: 62,
        completedAt: new Date(),
      },
      {
        taskId: todayRead.id,
        userId,
        date: todayStr,
        status: 'partial',
        completionPercent: 50,
        actualMinutes: 25,
      },
      {
        taskId: todayBuild.id,
        userId,
        date: todayStr,
        status: 'pending',
        completionPercent: 0,
        actualMinutes: 0,
      },
    ]);

    await tx
      .update(schema.users)
      .set({ onboardingCompleted: true })
      .where(eq(schema.users.id, userId));
  });
}
