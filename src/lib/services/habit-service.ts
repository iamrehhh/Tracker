import { and, asc, eq, gte } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { calculateHabitStreaks, type HabitStreakResult } from '@/lib/engine/habit-streaks';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import type { UserProfile } from '@/lib/auth/session';

export interface HabitWithStats {
  habit: typeof schema.habits.$inferSelect;
  goalTitle: string | null;
  streaks: HabitStreakResult;
  heatmapDays: { date: string; done: boolean }[];
}

export interface HabitsDashboardData {
  todayDate: string;
  habits: HabitWithStats[];
  overallHeatmap: { date: string; count: number; totalHabits: number }[];
}

export async function getHabitsDashboardData(
  userId: string,
  profile: UserProfile,
): Promise<HabitsDashboardData> {
  const db = getDb();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const heatmapStart = addDaysToDateString(todayDate, -125); // 18 weeks (126 days)

  const [habitsList, logs, goals] = await Promise.all([
    db
      .select()
      .from(schema.habits)
      .where(and(eq(schema.habits.userId, userId), eq(schema.habits.archived, false)))
      .orderBy(asc(schema.habits.createdAt)),
    db
      .select()
      .from(schema.habitLogs)
      .where(and(eq(schema.habitLogs.userId, userId), eq(schema.habitLogs.done, true))),
    db
      .select({ id: schema.yearlyGoals.id, title: schema.yearlyGoals.title })
      .from(schema.yearlyGoals)
      .where(eq(schema.yearlyGoals.userId, userId)),
  ]);

  const goalMap = new Map(goals.map((g) => [g.id, g.title]));
  const doneByHabit = new Map<string, Set<string>>();
  const countByDate = new Map<string, number>();

  for (const l of logs) {
    const set = doneByHabit.get(l.habitId) ?? new Set<string>();
    set.add(l.date);
    doneByHabit.set(l.habitId, set);
    if (l.date >= heatmapStart && l.date <= todayDate) {
      countByDate.set(l.date, (countByDate.get(l.date) ?? 0) + 1);
    }
  }

  const heatmapDates: string[] = [];
  for (let i = 0; i <= 125; i += 1) {
    heatmapDates.push(addDaysToDateString(heatmapStart, i));
  }

  const enriched: HabitWithStats[] = habitsList.map((habit) => {
    const doneSet = doneByHabit.get(habit.id) ?? new Set<string>();
    const streaks = calculateHabitStreaks({
      habit: {
        id: habit.id,
        scheduleType: habit.scheduleType,
        weekdays: habit.weekdays,
        targetPerPeriod: habit.targetPerPeriod,
        startDate: habit.startDate,
      },
      doneDates: Array.from(doneSet),
      todayDate,
      weekStartsOn: profile.weekStartsOn,
    });

    return {
      habit,
      goalTitle: habit.goalId ? (goalMap.get(habit.goalId) ?? null) : null,
      streaks,
      heatmapDays: heatmapDates.map((d) => ({ date: d, done: doneSet.has(d) })),
    };
  });

  const overallHeatmap = heatmapDates.map((d) => ({
    date: d,
    count: countByDate.get(d) ?? 0,
    totalHabits: habitsList.length,
  }));

  // Suppress unused import lint if gte not needed in future edits
  void gte;

  return {
    todayDate,
    habits: enriched,
    overallHeatmap,
  };
}
