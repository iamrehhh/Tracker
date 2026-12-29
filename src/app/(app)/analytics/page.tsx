import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getAnalyticsDashboardData } from '@/lib/services/analytics-service';
import { AnalyticsWorkspace } from '@/features/analytics/analytics-workspace';

export default async function AnalyticsPage() {
  const { userId, profile } = await requireAuthenticatedContext();
  const data = await getAnalyticsDashboardData(userId, profile, { range: '30d' });
  return <AnalyticsWorkspace initialData={data} />;
}
