import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { MILESTONE_PERIODS, MILESTONE_STATUSES } from '@/types/domain';

const createMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(200),
  period: z.enum(MILESTONE_PERIODS).default('month'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetValue: z.number().positive().nullable().optional(),
  weight: z.number().positive().default(1),
});

const updateMilestoneSchema = z.object({
  milestoneId: z.string().uuid(),
  title: z.string().trim().min(2).max(200).optional(),
  status: z.enum(MILESTONE_STATUSES).optional(),
  weight: z.number().positive().optional(),
  checkInNote: z.string().trim().max(1000).nullable().optional(),
});

export async function POST(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: goalId } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = createMilestoneSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid milestone payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const [goal] = await db
    .select({ id: schema.yearlyGoals.id })
    .from(schema.yearlyGoals)
    .where(and(eq(schema.yearlyGoals.id, goalId), eq(schema.yearlyGoals.userId, ctx.userId)))
    .limit(1);

  if (!goal) return NextResponse.json({ error: 'Goal not found' }, { status: 404 });

  const data = parsed.data;
  const [created] = await db
    .insert(schema.milestones)
    .values({
      goalId,
      userId: ctx.userId,
      title: data.title,
      period: data.period,
      startDate: data.startDate,
      endDate: data.endDate,
      targetValue: data.targetValue !== undefined && data.targetValue !== null ? String(data.targetValue) : null,
      weight: String(data.weight),
    })
    .returning();

  return NextResponse.json({ milestone: created }, { status: 201 });
}

export async function PATCH(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: goalId } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateMilestoneSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid milestone update', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const db = getDb();

  const [updated] = await db
    .update(schema.milestones)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.status !== undefined && {
        status: data.status,
        completedAt: data.status === 'completed' ? new Date() : null,
      }),
      ...(data.weight !== undefined && { weight: String(data.weight) }),
      ...(data.checkInNote !== undefined && { checkInNote: data.checkInNote }),
    })
    .where(
      and(
        eq(schema.milestones.id, data.milestoneId),
        eq(schema.milestones.goalId, goalId),
        eq(schema.milestones.userId, ctx.userId),
      ),
    )
    .returning();

  if (!updated) return NextResponse.json({ error: 'Milestone not found' }, { status: 404 });
  return NextResponse.json({ milestone: updated });
}

export async function DELETE(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: goalId } = await ctxRoute.params;
  const milestoneId = request.nextUrl.searchParams.get('milestoneId');
  if (!milestoneId) {
    return NextResponse.json({ error: 'milestoneId is required' }, { status: 400 });
  }

  const db = getDb();
  const [deleted] = await db
    .delete(schema.milestones)
    .where(
      and(
        eq(schema.milestones.id, milestoneId),
        eq(schema.milestones.goalId, goalId),
        eq(schema.milestones.userId, ctx.userId),
      ),
    )
    .returning();

  if (!deleted) return NextResponse.json({ error: 'Milestone not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
