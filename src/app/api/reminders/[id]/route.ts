import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

export async function DELETE(
  _req: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const db = getDb();
  const [deleted] = await db
    .delete(schema.reminders)
    .where(and(eq(schema.reminders.id, id), eq(schema.reminders.userId, ctx.userId)))
    .returning();

  if (!deleted) return NextResponse.json({ error: 'Reminder not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
