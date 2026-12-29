import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { DayLockedError, updateTaskLogStatus } from '@/lib/services/task-service';
import { MISS_REASON_TAGS, TASK_STATUSES } from '@/types/domain';

const updateLogSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(TASK_STATUSES),
  completionPercent: z.number().int().min(0).max(100).optional(),
  actualMinutes: z.number().int().min(0).max(1440).optional(),
  missReasonTag: z.enum(MISS_REASON_TAGS).nullable().optional(),
  missReasonNote: z.string().trim().max(500).nullable().optional(),
  auditReason: z.string().trim().max(200).optional(),
});

export async function PUT(
  request: NextRequest,
  ctxRoute: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: taskId } = await ctxRoute.params;
  const body = await request.json().catch(() => null);
  const parsed = updateLogSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid task log payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const log = await updateTaskLogStatus({
      userId: ctx.userId,
      taskId,
      dateStr: parsed.data.date,
      profile: ctx.profile,
      status: parsed.data.status,
      completionPercent: parsed.data.completionPercent,
      actualMinutes: parsed.data.actualMinutes,
      missReasonTag: parsed.data.missReasonTag,
      missReasonNote: parsed.data.missReasonNote,
      auditReason: parsed.data.auditReason,
    });
    return NextResponse.json({ log });
  } catch (err) {
    if (err instanceof DayLockedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update log' },
      { status: 400 },
    );
  }
}
