import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const markReadSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const [items, reminders] = await Promise.all([
    db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, ctx.userId))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(30),
    db
      .select()
      .from(schema.reminders)
      .where(eq(schema.reminders.userId, ctx.userId))
      .orderBy(asc(schema.reminders.remindAt))
      .limit(30),
  ]);

  const unreadCount = items.filter((n) => !n.readAt).length;
  return NextResponse.json({ notifications: items, reminders, unreadCount });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const db = getDb();
  if (parsed.data.markAll) {
    await db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(
        and(eq(schema.notifications.userId, ctx.userId), isNull(schema.notifications.readAt)),
      );
  } else if (parsed.data.notificationId) {
    await db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(schema.notifications.id, parsed.data.notificationId),
          eq(schema.notifications.userId, ctx.userId),
        ),
      );
  }

  return NextResponse.json({ ok: true });
}
