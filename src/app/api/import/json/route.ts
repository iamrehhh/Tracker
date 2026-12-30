import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/rate-limit';
import { importUserBackupJson, jsonBackupSchema } from '@/lib/services/backup-service';

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rate = checkRateLimit(`import-json:${ctx.userId}`, 5, 10 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${rate.retryAfterSeconds}s.` },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = jsonBackupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid Go Tracky JSON backup file', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const counts = await importUserBackupJson(ctx.userId, parsed.data);
  return NextResponse.json({ ok: true, imported: counts });
}
