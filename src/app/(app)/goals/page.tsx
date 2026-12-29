import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { GoalsWorkspace } from '@/features/goals/goals-workspace';

export default async function GoalsPage() {
  const { userId, profile } = await requireAuthenticatedContext();
  const goals = await listGoalsWithProgress(userId, profile, { includeArchived: true });
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const currentYear = Number(todayDate.slice(0, 4));

  return <GoalsWorkspace initialGoals={goals} currentYear={currentYear} />;
}
