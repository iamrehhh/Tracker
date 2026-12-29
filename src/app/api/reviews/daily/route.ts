import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { executeTaskRollover, getDailyReviewData } from '@/lib/services/review-service';
import { DayLockedError, updateTaskLogStatus } from '@/lib/services/task-service';
import { MISS_REASON_TAGS } from '@/types/domain';

const reviewActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('reflection'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    whatWentWell: z.string().max(4000),
    whatToImprove: z.string().max(4000),
  }),
  z.object({
    kind: z.literal('miss_reason'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    taskId: z.string().uuid(),
    status: z.enum(['missed', 'partial']),
    missReasonTag: z.enum(MISS_REASON_TAGS),
    missReasonNote: z.string().max(500).nullable().optional(),
  }),
  z.object({
    kind: z.literal('rollover'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    taskId: z.string().uuid(),
    action: z.enum(['moved_tomorrow', 'rescheduled', 'dropped']),
    targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
]);

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const dateParam = request.nextUrl.searchParams.get('date');
  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const dateStr = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayStr;

  const review = await getDailyReviewData(ctx.userId, dateStr, ctx.profile);
  return NextResponse.json(review);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = reviewActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid review action', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const db = getDb();

  try {
    if (payload.kind === 'reflection') {
      await db
        .update(schema.reviews)
        .set({
          reflectionAnswers: {
            whatWentWell: payload.whatWentWell,
            whatToImprove: payload.whatToImprove,
          },
        })
        .where(
          and(
            eq(schema.reviews.userId, ctx.userId),
            eq(schema.reviews.type, 'daily'),
            eq(schema.reviews.periodStart, payload.date),
          ),
        );
      return NextResponse.json({ ok: true });
    }

    if (payload.kind === 'miss_reason') {
      const log = await updateTaskLogStatus({
        userId: ctx.userId,
        taskId: payload.taskId,
        dateStr: payload.date,
        profile: ctx.profile,
        status: payload.status,
        missReasonTag: payload.missReasonTag,
        missReasonNote: payload.missReasonNote ?? null,
        auditReason: 'EOD miss reason recorded',
      });
      return NextResponse.json({ log });
    }

    const res = await executeTaskRollover({
      userId: ctx.userId,
      taskId: payload.taskId,
      sourceDate: payload.date,
      action: payload.action,
      targetDate: payload.targetDate,
      profile: ctx.profile,
    });
    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof DayLockedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to save review action' },
      { status: 400 },
    );
  }
}
