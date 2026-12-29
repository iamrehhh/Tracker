import { asc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getZonedInstantUtc } from '@/lib/engine/timezone';

const createReminderSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  recurrenceRule: z.string().max(300).nullable().optional(),
  channel: z.enum(['push', 'email', 'both']).default('both'),
  linkedTaskId: z.string().uuid().nullable().optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const items = await db
    .select()
    .from(schema.reminders)
    .where(eq(schema.reminders.userId, ctx.userId))
    .orderBy(asc(schema.reminders.remindAt));

  return NextResponse.json({ reminders: items });
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createReminderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid reminder payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const remindAt = getZonedInstantUtc(data.date, data.time, ctx.profile.timezone);
  const db = getDb();

  const [created] = await db
    .insert(schema.reminders)
    .values({
      userId: ctx.userId,
      title: data.title,
      remindAt,
      recurrenceRule: data.recurrenceRule ?? null,
      channel: data.channel,
      linkedTaskId: data.linkedTaskId ?? null,
      status: 'pending',
    })
    .returning();

  return NextResponse.json({ reminder: created }, { status: 201 });
}
