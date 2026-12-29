import { and, eq, sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getDayPlannerData, syncTaskLinkedReminder } from '@/lib/services/task-service';
import { GOAL_CATEGORIES, PRIORITIES } from '@/types/domain';

const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(240),
  notes: z.string().trim().max(4000).nullable().optional(),
  category: z.enum(GOAL_CATEGORIES).default('personal'),
  priority: z.enum(PRIORITIES).default('medium'),
  estimatedMinutes: z.number().int().min(1).max(720).default(30),
  contributionValue: z.number().positive().max(10000).default(1),
  goalId: z.string().uuid().nullable().optional(),
  milestoneId: z.string().uuid().nullable().optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  recurrenceRule: z.string().max(300).nullable().optional(),
  reminderOffsetMinutes: z.number().int().min(0).max(1440).nullable().optional(),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const requestedDate = request.nextUrl.searchParams.get('date');
  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const dateStr =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : todayStr;

  const data = await getDayPlannerData(ctx.userId, dateStr, ctx.profile);
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid task payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const db = getDb();

  // Verify linked goal belongs to user if specified
  if (data.goalId) {
    const [goal] = await db
      .select({ id: schema.yearlyGoals.id })
      .from(schema.yearlyGoals)
      .where(and(eq(schema.yearlyGoals.id, data.goalId), eq(schema.yearlyGoals.userId, ctx.userId)))
      .limit(1);
    if (!goal) {
      return NextResponse.json({ error: 'Linked goal not found' }, { status: 404 });
    }
  }

  const [maxSort] = await db
    .select({ maxOrder: sql<number>`COALESCE(MAX(${schema.tasks.sortOrder}), -1)` })
    .from(schema.tasks)
    .where(
      and(
        eq(schema.tasks.userId, ctx.userId),
        eq(schema.tasks.scheduledDate, data.scheduledDate),
      ),
    );

  const [created] = await db
    .insert(schema.tasks)
    .values({
      userId: ctx.userId,
      title: data.title,
      notes: data.notes ?? null,
      category: data.category,
      priority: data.priority,
      estimatedMinutes: data.estimatedMinutes,
      contributionValue: String(data.contributionValue),
      goalId: data.goalId ?? null,
      milestoneId: data.milestoneId ?? null,
      scheduledDate: data.scheduledDate,
      scheduledTime: data.scheduledTime ?? null,
      recurrenceRule: data.recurrenceRule ?? null,
      reminderOffsetMinutes: data.reminderOffsetMinutes ?? null,
      sortOrder: (Number(maxSort?.maxOrder ?? -1) || 0) + 1,
    })
    .returning();

  await syncTaskLinkedReminder({ userId: ctx.userId, task: created, profile: ctx.profile });

  return NextResponse.json({ task: created }, { status: 201 });
}
