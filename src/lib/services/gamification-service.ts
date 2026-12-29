import { and, eq, gte, lte } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { computeDailyStats } from '@/lib/engine/daily-stats';
import { computeDailyExecutionStreak } from '@/lib/engine/streaks';
import { addDaysToDateString, getPlannerDateInTimezone, getWeekBounds } from '@/lib/engine/timezone';
import { listGoalsWithProgress, type GoalWithProgress } from './goal-service';
import type { UserProfile } from '@/lib/auth/session';

export interface BadgeDefinition {
  type: string;
  title: string;
  description: string;
}

export const BADGE_CATALOG: Record<string, BadgeDefinition> = {
  streak_7: {
    type: 'streak_7',
    title: '7-Day Rhythm',
    description: '7 consecutive days of focused execution without missed tasks.',
  },
  perfect_week: {
    type: 'perfect_week',
    title: 'Perfect Week',
    description: 'Completed 100% of planned tasks (5+ tasks) in a week.',
  },
  journal_30: {
    type: 'journal_30',
    title: '30 Days of Reflection',
    description: 'Recorded 30 daily journal entries.',
  },
  focus_10h: {
    type: 'focus_10h',
    title: 'Deep Focus (10h)',
    description: 'Logged 10+ hours in Pomodoro focus sessions.',
  },
  first_goal_achieved: {
    type: 'first_goal_achieved',
    title: 'Milestone Reached',
    description: 'Achieved your first yearly goal.',
  },
};

export interface GamificationSummary {
  enabled: boolean;
  weeklyScore: number;
  currentStreak: number;
  longestStreak: number;
  earnedBadges: {
    type: string;
    title: string;
    description: string;
    earnedAt: string;
  }[];
}

export async function getGamificationSummary(
  userId: string,
  profile: UserProfile,
  preloadedGoals?: GoalWithProgress[],
): Promise<GamificationSummary> {
  if (!profile.settings.gamificationEnabled) {
    return {
      enabled: false,
      weeklyScore: 0,
      currentStreak: 0,
      longestStreak: 0,
      earnedBadges: [],
    };
  }

  const db = getDb();
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const weekBounds = getWeekBounds(todayStr, profile.weekStartsOn);
  const ninetyDaysAgo = addDaysToDateString(todayStr, -90);

  const [recentLogs, weekHabitLogs, journalCountRows, focusRows, goalsWithProgress, existingBadges] =
    await Promise.all([
      db
        .select()
        .from(schema.taskLogs)
        .where(
          and(
            eq(schema.taskLogs.userId, userId),
            gte(schema.taskLogs.date, ninetyDaysAgo),
            lte(schema.taskLogs.date, todayStr),
          ),
        ),
      db
        .select()
        .from(schema.habitLogs)
        .where(
          and(
            eq(schema.habitLogs.userId, userId),
            gte(schema.habitLogs.date, weekBounds.start),
            lte(schema.habitLogs.date, weekBounds.end),
          ),
        ),
      db
        .select({ id: schema.journalEntries.id })
        .from(schema.journalEntries)
        .where(eq(schema.journalEntries.userId, userId)),
      db
        .select({ actualMinutes: schema.focusSessions.actualMinutes })
        .from(schema.focusSessions)
        .where(
          and(
            eq(schema.focusSessions.userId, userId),
            eq(schema.focusSessions.status, 'completed'),
          ),
        ),
      preloadedGoals
        ? Promise.resolve(preloadedGoals)
        : listGoalsWithProgress(userId, profile),
      db
        .select()
        .from(schema.achievements)
        .where(eq(schema.achievements.userId, userId)),
    ]);

  // Streak calculation
  const byDate = new Map<
    string,
    { date: string; doneOrPartialCount: number; missedCount: number; pendingCount: number }
  >();
  for (const l of recentLogs) {
    const entry = byDate.get(l.date) ?? {
      date: l.date,
      doneOrPartialCount: 0,
      missedCount: 0,
      pendingCount: 0,
    };
    if (l.status === 'done' || l.status === 'partial') entry.doneOrPartialCount += 1;
    else if (l.status === 'missed') entry.missedCount += 1;
    else if (l.status === 'pending') entry.pendingCount += 1;
    byDate.set(l.date, entry);
  }
  const streak = computeDailyExecutionStreak(Array.from(byDate.values()), todayStr);

  // Weekly score (0-100)
  const weekLogs = recentLogs.filter(
    (l) => l.date >= weekBounds.start && l.date <= weekBounds.end,
  );
  const weekTaskStats = computeDailyStats(
    weekLogs.map((l) => ({
      status: l.status,
      completionPercent: l.completionPercent,
      estimatedMinutes: 30,
      actualMinutes: l.actualMinutes,
    })),
  );
  const habitPct =
    weekHabitLogs.length > 0
      ? Math.round((weekHabitLogs.filter((h) => h.done).length / weekHabitLogs.length) * 100)
      : weekTaskStats.completionPercent;

  const weeklyScore = Math.round(weekTaskStats.completionPercent * 0.7 + habitPct * 0.3);

  // Evaluate badge unlocks idempotently
  const toUnlock: string[] = [];
  if (streak.longestStreak >= 7) toUnlock.push('streak_7');
  if (weekTaskStats.totalTasks >= 5 && weekTaskStats.completionPercent === 100) {
    toUnlock.push('perfect_week');
  }
  if (journalCountRows.length >= 30) toUnlock.push('journal_30');
  const totalFocusMins = focusRows.reduce((s, r) => s + (r.actualMinutes ?? 0), 0);
  if (totalFocusMins >= 600) toUnlock.push('focus_10h');
  if (
    goalsWithProgress.some(
      (g) => g.goal.status === 'achieved' || g.progress.meetsAchievementRule,
    )
  ) {
    toUnlock.push('first_goal_achieved');
  }

  const existingSet = new Set(existingBadges.map((b) => b.type));
  for (const badgeType of toUnlock) {
    if (!existingSet.has(badgeType)) {
      await db
        .insert(schema.achievements)
        .values({
          userId,
          type: badgeType,
          periodKey: 'once',
          metadata: {},
        })
        .onConflictDoNothing();
    }
  }

  const finalBadges =
    toUnlock.some((t) => !existingSet.has(t))
      ? await db
          .select()
          .from(schema.achievements)
          .where(eq(schema.achievements.userId, userId))
      : existingBadges;

  return {
    enabled: true,
    weeklyScore,
    currentStreak: streak.currentStreak,
    longestStreak: streak.longestStreak,
    earnedBadges: finalBadges
      .filter((b) => BADGE_CATALOG[b.type])
      .map((b) => ({
        type: b.type,
        title: BADGE_CATALOG[b.type].title,
        description: BADGE_CATALOG[b.type].description,
        earnedAt: b.earnedAt.toISOString(),
      })),
  };
}
