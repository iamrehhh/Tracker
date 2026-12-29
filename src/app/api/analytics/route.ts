import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getAnalyticsDashboardData, type AnalyticsRange } from '@/lib/services/analytics-service';
import { GOAL_CATEGORIES, type GoalCategory } from '@/types/domain';

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const rangeParam = sp.get('range');
  const range: AnalyticsRange =
    rangeParam === '7d' || rangeParam === '30d' || rangeParam === '90d' || rangeParam === 'ytd'
      ? rangeParam
      : '30d';

  const catParam = sp.get('category');
  const category = GOAL_CATEGORIES.includes(catParam as GoalCategory)
    ? (catParam as GoalCategory)
    : undefined;

  const data = await getAnalyticsDashboardData(ctx.userId, ctx.profile, { range, category });
  return NextResponse.json(data);
}
