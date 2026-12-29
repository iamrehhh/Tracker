import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const updateInboxSchema = z.object({
  text: z.string().trim().min(1).max(400).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  done: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateInboxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid inbox update' }, { status: 400 });
  }

  const data = parsed.data;
  const db = getDb();
  const [updated] = await db
    .update(schema.inboxItems)
    .set({
      ...(data.text !== undefined && { text: data.text }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
      ...(data.done !== undefined && {
        done: data.done,
        doneAt: data.done ? new Date() : null,
      }),
    })
    .where(and(eq(schema.inboxItems.id, id), eq(schema.inboxItems.userId, ctx.userId)))
    .returning();

  if (!updated) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  return NextResponse.json({ item: updated });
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
    .delete(schema.inboxItems)
    .where(and(eq(schema.inboxItems.id, id), eq(schema.inboxItems.userId, ctx.userId)))
    .returning();

  if (!deleted) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
