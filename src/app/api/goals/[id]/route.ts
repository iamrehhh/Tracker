import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getGoalDetail } from '@/lib/services/goal-service';
import {
  achievementRuleSchema,
  GOAL_CATEGORIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  PRIORITIES,
} from '@/types/domain';

const updateGoalSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(GOAL_CATEGORIES).optional(),
  type: z.enum(GOAL_TYPES).optional(),
  targetValue: z.number().positive().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  achievementRule: achievementRuleSchema.optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
  dropReason: z.string().trim().max(500).nullable().optional(),
  priority: z.enum(PRIORITIES).optional(),
  archived: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const detail = await getGoalDetail(ctx.userId, id, ctx.profile);
  if (!detail) return NextResponse.json({ error: 'Goal not found' }, { status: 404 });

  return NextResponse.json(detail);
}

export async function PATCH(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateGoalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid goal update', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  if (data.status === 'dropped' && !data.dropReason?.trim()) {
    return NextResponse.json(
      { error: 'Please provide a reason when dropping a goal.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [updated] = await db
    .update(schema.yearlyGoals)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.category !== undefined && { category: data.category }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.targetValue !== undefined && { targetValue: String(data.targetValue) }),
      ...(data.unit !== undefined && { unit: data.unit }),
      ...(data.achievementRule !== undefined && { achievementRule: data.achievementRule }),
      ...(data.deadline !== undefined && { deadline: data.deadline }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.dropReason !== undefined && { dropReason: data.dropReason }),
      ...(data.priority !== undefined && { priority: data.priority }),
      ...(data.archived !== undefined && { archived: data.archived }),
    })
    .where(and(eq(schema.yearlyGoals.id, id), eq(schema.yearlyGoals.userId, ctx.userId)))
    .returning();

  if (!updated) return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
  return NextResponse.json({ goal: updated });
}

export async function DELETE(
  _req: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const db = getDb();
  const [deleted] = await db
    .delete(schema.yearlyGoals)
    .where(and(eq(schema.yearlyGoals.id, id), eq(schema.yearlyGoals.userId, ctx.userId)))
    .returning();

  if (!deleted) return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
