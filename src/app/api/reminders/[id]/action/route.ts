import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { updateTaskLogStatus } from '@/lib/services/task-service';

const actionSchema = z.object({
  action: z.enum(['snooze', 'mark_done', 'dismiss']),
  snoozeMinutes: z.number().int().min(1).max(1440).default(15),
});

export async function POST(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reminder action' }, { status: 400 });
  }

  const db = getDb();
  const [reminder] = await db
    .select()
    .from(schema.reminders)
    .where(and(eq(schema.reminders.id, id), eq(schema.reminders.userId, ctx.userId)))
    .limit(1);

  if (!reminder) {
    return NextResponse.json({ error: 'Reminder not found' }, { status: 404 });
  }

  if (parsed.data.action === 'snooze') {
    const snoozedUntil = new Date(Date.now() + parsed.data.snoozeMinutes * 60_000);
    const [updated] = await db
      .update(schema.reminders)
      .set({
        status: 'snoozed',
        snoozedUntil,
        remindAt: snoozedUntil,
      })
      .where(eq(schema.reminders.id, reminder.id))
      .returning();
    return NextResponse.json({ reminder: updated });
  }

  if (parsed.data.action === 'mark_done') {
    const [updated] = await db
      .update(schema.reminders)
      .set({ status: 'completed' })
      .where(eq(schema.reminders.id, reminder.id))
      .returning();

    if (reminder.linkedTaskId) {
      const todayStr = getPlannerDateInTimezone(
        new Date(),
        ctx.profile.timezone,
        ctx.profile.dayStartsAt,
      );
      await updateTaskLogStatus({
        userId: ctx.userId,
        taskId: reminder.linkedTaskId,
        dateStr: todayStr,
        profile: ctx.profile,
        status: 'done',
        auditReason: 'Marked done from reminder notification',
      }).catch(() => undefined);
    }

    return NextResponse.json({ reminder: updated });
  }

  const [dismissed] = await db
    .update(schema.reminders)
    .set({ status: 'dismissed' })
    .where(eq(schema.reminders.id, reminder.id))
    .returning();
  return NextResponse.json({ reminder: dismissed });
}
