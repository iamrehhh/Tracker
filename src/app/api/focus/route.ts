import { and, desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';

const startFocusSchema = z.object({
  taskId: z.string().uuid().nullable().optional(),
  plannedMinutes: z.number().int().min(1).max(180).default(25),
});

const finishFocusSchema = z.object({
  sessionId: z.string().uuid(),
  action: z.enum(['complete', 'cancel']),
  actualMinutes: z.number().int().min(0).max(360).optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const [active] = await db
    .select()
    .from(schema.focusSessions)
    .where(
      and(
        eq(schema.focusSessions.userId, ctx.userId),
        eq(schema.focusSessions.status, 'running'),
      ),
    )
    .orderBy(desc(schema.focusSessions.startedAt))
    .limit(1);

  let taskTitle: string | null = null;
  if (active?.taskId) {
    const [task] = await db
      .select({ title: schema.tasks.title })
      .from(schema.tasks)
      .where(eq(schema.tasks.id, active.taskId))
      .limit(1);
    taskTitle = task?.title ?? null;
  }

  return NextResponse.json({ activeSession: active ?? null, taskTitle });
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = startFocusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid focus session payload' }, { status: 400 });
  }

  const db = getDb();

  // Cancel any stale running sessions before starting a new one
  await db
    .update(schema.focusSessions)
    .set({ status: 'cancelled', endedAt: new Date() })
    .where(
      and(
        eq(schema.focusSessions.userId, ctx.userId),
        eq(schema.focusSessions.status, 'running'),
      ),
    );

  const [created] = await db
    .insert(schema.focusSessions)
    .values({
      userId: ctx.userId,
      taskId: parsed.data.taskId ?? null,
      startedAt: new Date(),
      plannedMinutes: parsed.data.plannedMinutes,
      status: 'running',
    })
    .returning();

  return NextResponse.json({ session: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = finishFocusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid finish payload' }, { status: 400 });
  }

  const db = getDb();
  const [session] = await db
    .select()
    .from(schema.focusSessions)
    .where(
      and(
        eq(schema.focusSessions.id, parsed.data.sessionId),
        eq(schema.focusSessions.userId, ctx.userId),
      ),
    )
    .limit(1);

  if (!session) {
    return NextResponse.json({ error: 'Focus session not found' }, { status: 404 });
  }

  const now = new Date();
  const elapsedMinutes = Math.max(
    1,
    Math.round((now.getTime() - session.startedAt.getTime()) / 60_000),
  );
  const actualMinutes =
    parsed.data.action === 'cancel'
      ? 0
      : Math.min(360, parsed.data.actualMinutes ?? elapsedMinutes);

  const [updated] = await db
    .update(schema.focusSessions)
    .set({
      status: parsed.data.action === 'complete' ? 'completed' : 'cancelled',
      endedAt: now,
      actualMinutes,
    })
    .where(eq(schema.focusSessions.id, session.id))
    .returning();

  // Credit actual focus minutes to the linked task's log for today
  if (parsed.data.action === 'complete' && session.taskId && actualMinutes > 0) {
    const todayStr = getPlannerDateInTimezone(
      now,
      ctx.profile.timezone,
      ctx.profile.dayStartsAt,
    );
    const [existingLog] = await db
      .select()
      .from(schema.taskLogs)
      .where(
        and(
          eq(schema.taskLogs.taskId, session.taskId),
          eq(schema.taskLogs.userId, ctx.userId),
          eq(schema.taskLogs.date, todayStr),
        ),
      )
      .limit(1);

    if (existingLog) {
      await db
        .update(schema.taskLogs)
        .set({ actualMinutes: existingLog.actualMinutes + actualMinutes })
        .where(eq(schema.taskLogs.id, existingLog.id));
    } else {
      await db
        .insert(schema.taskLogs)
        .values({
          taskId: session.taskId,
          userId: ctx.userId,
          date: todayStr,
          status: 'pending',
          completionPercent: 0,
          actualMinutes,
        })
        .onConflictDoNothing();
    }
  }

  return NextResponse.json({ session: updated });
}
