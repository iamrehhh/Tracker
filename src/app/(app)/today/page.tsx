import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { getDayPlannerData } from '@/lib/services/task-service';
import { TodayWorkspace } from '@/features/today/today-workspace';

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { userId, profile } = await requireAuthenticatedContext();
  const sp = await searchParams;
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const dateStr = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayStr;

  const [dayData, activeGoals] = await Promise.all([
    getDayPlannerData(userId, dateStr, profile),
    listGoalsWithProgress(userId, profile, { status: 'active' }),
  ]);

  return (
    <TodayWorkspace
      key={dayData.date}
      initialData={dayData}
      activeGoals={activeGoals}
      workloadLimitMinutes={profile.dailyWorkloadLimitMinutes}
      eodSummaryTime={profile.eodSummaryTime}
    />
  );
}
