import { requireAuthenticatedContext } from '@/lib/auth/session';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { getHabitsDashboardData } from '@/lib/services/habit-service';
import { HabitsWorkspace } from '@/features/habits/habits-workspace';

export default async function HabitsPage() {
  const { userId, profile } = await requireAuthenticatedContext();
  const [habitsData, activeGoals] = await Promise.all([
    getHabitsDashboardData(userId, profile),
    listGoalsWithProgress(userId, profile, { status: 'active' }),
  ]);

  return <HabitsWorkspace initialData={habitsData} activeGoals={activeGoals} />;
}
