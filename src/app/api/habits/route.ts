import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getHabitsDashboardData } from '@/lib/services/habit-service';

const createHabitSchema = z.object({
  title: z.string().trim().min(1).max(160),
  goalId: z.string().uuid().nullable().optional(),
  scheduleType: z.enum(['daily', 'weekdays', 'times_per_week']).default('daily'),
  weekdays: z.array(z.number().int().min(0).max(6)).nullable().optional(),
  targetPerPeriod: z.number().int().min(1).max(7).default(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const data = await getHabitsDashboardData(ctx.userId, ctx.profile);
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createHabitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid habit payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const data = parsed.data;
  const db = getDb();

  const [created] = await db
    .insert(schema.habits)
    .values({
      userId: ctx.userId,
      goalId: data.goalId ?? null,
      title: data.title,
      scheduleType: data.scheduleType,
      weekdays: data.scheduleType === 'weekdays' ? (data.weekdays ?? [1, 2, 3, 4, 5]) : null,
      targetPerPeriod: data.targetPerPeriod,
      startDate: data.startDate ?? todayStr,
    })
    .returning();

  return NextResponse.json({ habit: created }, { status: 201 });
}
