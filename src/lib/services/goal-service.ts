import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { calculateGoalProgress, type GoalProgressResult } from '@/lib/engine/goal-progress';
import { getCalendarDateInTimezone, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import type { UserProfile } from '@/lib/auth/session';
import type { GoalCategory, GoalStatus } from '@/types/domain';

export interface GoalWithProgress {
  goal: typeof schema.yearlyGoals.$inferSelect;
  milestones: (typeof schema.milestones.$inferSelect)[];
  progress: GoalProgressResult;
}

export async function listGoalsWithProgress(
  userId: string,
  profile: Pick<UserProfile, 'timezone' | 'dayStartsAt' | 'weekStartsOn'>,
  filters?: {
    year?: number;
    category?: GoalCategory;
    status?: GoalStatus;
    includeArchived?: boolean;
  },
): Promise<GoalWithProgress[]> {
  const db = getDb();
  const conditions = [eq(schema.yearlyGoals.userId, userId)];

  if (filters?.year) {
    conditions.push(eq(schema.yearlyGoals.year, filters.year));
  }
  if (filters?.category) {
    conditions.push(eq(schema.yearlyGoals.category, filters.category));
  }
  if (filters?.status) {
    conditions.push(eq(schema.yearlyGoals.status, filters.status));
  }
  if (!filters?.includeArchived) {
    conditions.push(eq(schema.yearlyGoals.archived, false));
  }

  const goals = await db
    .select()
    .from(schema.yearlyGoals)
    .where(and(...conditions))
    .orderBy(desc(schema.yearlyGoals.year), asc(schema.yearlyGoals.priority), desc(schema.yearlyGoals.createdAt));

  if (goals.length === 0) {
    return [];
  }

  const goalIds = goals.map((g) => g.id);

  const [allMilestones, linkedTasks, linkedHabits] = await Promise.all([
    db
      .select()
      .from(schema.milestones)
      .where(and(eq(schema.milestones.userId, userId), inArray(schema.milestones.goalId, goalIds)))
      .orderBy(asc(schema.milestones.sortOrder), asc(schema.milestones.startDate)),
    db
      .select()
      .from(schema.tasks)
      .where(and(eq(schema.tasks.userId, userId), inArray(schema.tasks.goalId, goalIds))),
    db
      .select()
      .from(schema.habits)
      .where(and(eq(schema.habits.userId, userId), inArray(schema.habits.goalId, goalIds))),
  ]);

  const taskIds = linkedTasks.map((t) => t.id);
  const habitIds = linkedHabits.map((h) => h.id);

  const [taskLogRows, habitLogRows] = await Promise.all([
    taskIds.length > 0
      ? db
          .select()
          .from(schema.taskLogs)
          .where(and(eq(schema.taskLogs.userId, userId), inArray(schema.taskLogs.taskId, taskIds)))
      : Promise.resolve([]),
    habitIds.length > 0
      ? db
          .select()
          .from(schema.habitLogs)
          .where(and(eq(schema.habitLogs.userId, userId), inArray(schema.habitLogs.habitId, habitIds)))
      : Promise.resolve([]),
  ]);

  const taskMap = new Map(linkedTasks.map((t) => [t.id, t]));
  const habitMap = new Map(linkedHabits.map((h) => [h.id, h]));

  const asOfDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);

  return goals.map((goal) => {
    const goalMilestones = allMilestones.filter((m) => m.goalId === goal.id);
    const goalTaskLogs = taskLogRows
      .filter((log) => taskMap.get(log.taskId)?.goalId === goal.id)
      .map((log) => {
        const t = taskMap.get(log.taskId)!;
        return {
          date: log.date,
          status: log.status,
          completionPercent: log.completionPercent,
          contributionValue: Number(t.contributionValue) || 1,
        };
      });

    const goalHabitLogs = habitLogRows
      .filter((log) => habitMap.get(log.habitId)?.goalId === goal.id)
      .map((log) => ({
        date: log.date,
        done: log.done,
      }));

    const createdAtDate = getCalendarDateInTimezone(goal.createdAt, profile.timezone);

    const progress = calculateGoalProgress({
      goal: {
        id: goal.id,
        year: goal.year,
        type: goal.type,
        targetValue: Number(goal.targetValue) || 1,
        status: goal.status,
        deadline: goal.deadline,
        createdAtDate,
        achievementRule: goal.achievementRule,
      },
      taskLogs: goalTaskLogs,
      habitLogs: goalHabitLogs,
      milestones: goalMilestones.map((m) => ({
        status: m.status,
        weight: Number(m.weight) || 1,
      })),
      asOfDate,
      weekStartsOn: profile.weekStartsOn,
    });

    return {
      goal,
      milestones: goalMilestones,
      progress,
    };
  });
}

export async function getGoalDetail(
  userId: string,
  goalId: string,
  profile: Pick<UserProfile, 'timezone' | 'dayStartsAt' | 'weekStartsOn'>,
) {
  const db = getDb();
  const [goal] = await db
    .select()
    .from(schema.yearlyGoals)
    .where(and(eq(schema.yearlyGoals.id, goalId), eq(schema.yearlyGoals.userId, userId)))
    .limit(1);

  if (!goal) {
    return null;
  }

  const [goalsWithProgress, linkedTasks] = await Promise.all([
    listGoalsWithProgress(userId, profile, { includeArchived: true }),
    db
      .select()
      .from(schema.tasks)
      .where(and(eq(schema.tasks.userId, userId), eq(schema.tasks.goalId, goalId)))
      .orderBy(desc(schema.tasks.scheduledDate)),
  ]);

  const found = goalsWithProgress.find((g) => g.goal.id === goalId);
  if (!found) return null;

  const taskIds = linkedTasks.map((t) => t.id);
  const logs =
    taskIds.length > 0
      ? await db
          .select()
          .from(schema.taskLogs)
          .where(and(eq(schema.taskLogs.userId, userId), inArray(schema.taskLogs.taskId, taskIds)))
          .orderBy(desc(schema.taskLogs.date))
      : [];

  return {
    ...found,
    linkedTasks,
    recentLogs: logs.slice(0, 30),
  };
}
