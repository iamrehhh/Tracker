import { NextResponse } from 'next/server';
import { getAuthenticatedContext, invalidateUserProfileCache } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/rate-limit';
import { loadDemoDataForUser } from '@/lib/services/settings-service';

export async function POST() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rate = checkRateLimit(`demo:${ctx.userId}`, 5, 10 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many demo requests' }, { status: 429 });
  }

  await loadDemoDataForUser(ctx.userId, ctx.profile);
  invalidateUserProfileCache(ctx.userId);
  return NextResponse.json({ ok: true });
}
