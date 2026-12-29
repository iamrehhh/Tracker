import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const updateHabitSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  archived: z.boolean().optional(),
  goalId: z.string().uuid().nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateHabitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid update' }, { status: 400 });
  }

  const db = getDb();
  const [updated] = await db
    .update(schema.habits)
    .set(parsed.data)
    .where(and(eq(schema.habits.id, id), eq(schema.habits.userId, ctx.userId)))
    .returning();

  if (!updated) return NextResponse.json({ error: 'Habit not found' }, { status: 404 });
  return NextResponse.json({ habit: updated });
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
    .delete(schema.habits)
    .where(and(eq(schema.habits.id, id), eq(schema.habits.userId, ctx.userId)))
    .returning();

  if (!deleted) return NextResponse.json({ error: 'Habit not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
