import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getCalendarRangeData } from '@/lib/services/calendar-service';
import { GOAL_CATEGORIES, type GoalCategory } from '@/types/domain';

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const start = sp.get('start');
  const end = sp.get('end');

  if (!start || !end || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return NextResponse.json({ error: 'Valid start and end dates are required' }, { status: 400 });
  }

  const categoryParam = sp.get('category');
  const category = GOAL_CATEGORIES.includes(categoryParam as GoalCategory)
    ? (categoryParam as GoalCategory)
    : undefined;
  const goalId = sp.get('goalId') || undefined;

  const data = await getCalendarRangeData(ctx.userId, start, end, ctx.profile, {
    category,
    goalId,
  });

  return NextResponse.json(data);
}
