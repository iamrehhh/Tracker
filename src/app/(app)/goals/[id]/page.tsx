import { notFound } from 'next/navigation';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getGoalDetail } from '@/lib/services/goal-service';
import { GoalDetailView } from '@/features/goals/goal-detail-view';

export default async function GoalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { userId, profile } = await requireAuthenticatedContext();
  const { id } = await params;
  const detail = await getGoalDetail(userId, id, profile);
  if (!detail) {
    notFound();
  }
  return <GoalDetailView detail={detail} />;
}
