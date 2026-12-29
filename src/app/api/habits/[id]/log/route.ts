import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const logHabitSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  done: z.boolean(),
  note: z.string().max(400).nullable().optional(),
});

export async function POST(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: habitId } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = logHabitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid habit log' }, { status: 400 });
  }

  const db = getDb();
  const [habit] = await db
    .select({ id: schema.habits.id })
    .from(schema.habits)
    .where(and(eq(schema.habits.id, habitId), eq(schema.habits.userId, ctx.userId)))
    .limit(1);

  if (!habit) return NextResponse.json({ error: 'Habit not found' }, { status: 404 });

  const [saved] = await db
    .insert(schema.habitLogs)
    .values({
      habitId,
      userId: ctx.userId,
      date: parsed.data.date,
      done: parsed.data.done,
      note: parsed.data.note ?? null,
    })
    .onConflictDoUpdate({
      target: [schema.habitLogs.habitId, schema.habitLogs.date],
      set: {
        done: parsed.data.done,
        note: parsed.data.note ?? null,
      },
    })
    .returning();

  return NextResponse.json({ log: saved });
}
