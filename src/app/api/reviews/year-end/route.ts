import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getYearEndReportData } from '@/lib/services/year-end-service';

const saveAnnualReflectionSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  biggestWins: z.string().max(4000),
  hardestLessons: z.string().max(4000),
  nextYearTheme: z.string().max(2000),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const yearParam = Number(request.nextUrl.searchParams.get('year') ?? todayStr.slice(0, 4));
  const year = Number.isInteger(yearParam) && yearParam >= 2020 && yearParam <= 2100
    ? yearParam
    : Number(todayStr.slice(0, 4));

  const report = await getYearEndReportData(ctx.userId, year, ctx.profile);
  return NextResponse.json(report);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = saveAnnualReflectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid annual reflection' }, { status: 400 });
  }

  const { year, biggestWins, hardestLessons, nextYearTheme } = parsed.data;
  const periodStart = `${year}-01-01`;
  const periodEnd = `${year}-12-31`;
  const db = getDb();

  await db
    .insert(schema.reviews)
    .values({
      userId: ctx.userId,
      type: 'yearly',
      periodStart,
      periodEnd,
      autoStats: {},
      reflectionAnswers: { biggestWins, hardestLessons, nextYearTheme },
    })
    .onConflictDoUpdate({
      target: [schema.reviews.userId, schema.reviews.type, schema.reviews.periodStart],
      set: {
        reflectionAnswers: { biggestWins, hardestLessons, nextYearTheme },
      },
    });

  return NextResponse.json({ ok: true });
}
