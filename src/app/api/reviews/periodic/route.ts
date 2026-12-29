import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getMissReasonAnalytics, getPeriodReviewData } from '@/lib/services/review-service';

const savePeriodicReflectionSchema = z.object({
  type: z.enum(['weekly', 'monthly']),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  whatWorked: z.string().max(4000),
  whatDidnt: z.string().max(4000),
  whatToChange: z.string().max(4000),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const view = sp.get('view') ?? 'weekly';
  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const dateParam = sp.get('date');
  const anchorDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayStr;

  if (view === 'reasons') {
    const days = Math.min(366, Math.max(7, Number(sp.get('days') ?? '30') || 30));
    const startDate = addDaysToDateString(todayStr, -(days - 1));
    const data = await getMissReasonAnalytics(ctx.userId, startDate, todayStr);
    return NextResponse.json(data);
  }

  const type = view === 'monthly' ? 'monthly' : 'weekly';
  const review = await getPeriodReviewData(ctx.userId, type, anchorDate, ctx.profile);
  return NextResponse.json(review);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = savePeriodicReflectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reflection payload' }, { status: 400 });
  }

  const db = getDb();
  await db
    .update(schema.reviews)
    .set({
      reflectionAnswers: {
        whatWorked: parsed.data.whatWorked,
        whatDidnt: parsed.data.whatDidnt,
        whatToChange: parsed.data.whatToChange,
      },
    })
    .where(
      and(
        eq(schema.reviews.userId, ctx.userId),
        eq(schema.reviews.type, parsed.data.type),
        eq(schema.reviews.periodStart, parsed.data.periodStart),
      ),
    );

  return NextResponse.json({ ok: true });
}
