import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { GOAL_CATEGORIES, PRIORITIES } from '@/types/domain';

const promoteSchema = z.object({
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  goalId: z.string().uuid().nullable().optional(),
  category: z.enum(GOAL_CATEGORIES).default('personal'),
  priority: z.enum(PRIORITIES).default('medium'),
  estimatedMinutes: z.number().int().min(5).max(480).default(30),
});

export async function POST(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = promoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid promote payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const [item] = await db
    .select()
    .from(schema.inboxItems)
    .where(and(eq(schema.inboxItems.id, id), eq(schema.inboxItems.userId, ctx.userId)))
    .limit(1);

  if (!item) return NextResponse.json({ error: 'Inbox item not found' }, { status: 404 });

  const data = parsed.data;
  const result = await db.transaction(async (tx) => {
    const [task] = await tx
      .insert(schema.tasks)
      .values({
        userId: ctx.userId,
        goalId: data.goalId ?? null,
        title: item.text,
        category: data.category,
        priority: data.priority,
        estimatedMinutes: data.estimatedMinutes,
        contributionValue: '1',
        scheduledDate: data.scheduledDate,
      })
      .returning();

    const [updatedItem] = await tx
      .update(schema.inboxItems)
      .set({
        done: true,
        doneAt: new Date(),
        promotedTaskId: task.id,
      })
      .where(eq(schema.inboxItems.id, item.id))
      .returning();

    return { task, item: updatedItem };
  });

  return NextResponse.json(result, { status: 201 });
}
