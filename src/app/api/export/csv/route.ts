import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { exportTasksAndLogsCsv } from '@/lib/services/backup-service';

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const csv = await exportTasksAndLogsCsv(ctx.userId);
  const dateTag = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gotracky-task-logs-${dateTag}.csv"`,
    },
  });
}
