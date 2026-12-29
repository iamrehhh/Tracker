import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { deleteTaskWithScope, editTaskWithScope } from '@/lib/services/task-service';
import { GOAL_CATEGORIES, PRIORITIES } from '@/types/domain';

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  category: z.enum(GOAL_CATEGORIES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  estimatedMinutes: z.number().int().min(1).max(720).optional(),
  contributionValue: z.number().positive().max(10000).optional(),
  goalId: z.string().uuid().nullable().optional(),
  milestoneId: z.string().uuid().nullable().optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  recurrenceRule: z.string().max(300).nullable().optional(),
  reminderOffsetMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scope: z.enum(['single', 'future']).optional(),
});

export async function PATCH(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid task update', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { occurrenceDate, scope, ...updates } = parsed.data;
  const updated = await editTaskWithScope({
    userId: ctx.userId,
    taskId: id,
    occurrenceDate,
    scope,
    updates,
    profile: ctx.profile,
  });

  if (!updated) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  return NextResponse.json({ task: updated });
}

export async function DELETE(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const occurrenceDate = request.nextUrl.searchParams.get('occurrenceDate') ?? undefined;
  const scopeParam = request.nextUrl.searchParams.get('scope');
  const scope =
    scopeParam === 'single' || scopeParam === 'future' || scopeParam === 'all'
      ? scopeParam
      : 'all';

  const deleted = await deleteTaskWithScope({
    userId: ctx.userId,
    taskId: id,
    occurrenceDate,
    scope,
  });

  if (!deleted) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
