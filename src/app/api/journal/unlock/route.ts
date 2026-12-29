import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import {
  deriveDiaryEncryptionKey,
  sealDiarySessionCookie,
  verifyDiaryPin,
} from '@/lib/crypto/diary';
import { checkRateLimit } from '@/lib/rate-limit';
import { DIARY_UNLOCK_COOKIE } from '../route';

const unlockSchema = z.object({
  pin: z.string().min(4).max(64),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rate = checkRateLimit(`diary-unlock:${ctx.userId}`, 5, 5 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many PIN attempts. Try again in ${rate.retryAfterSeconds}s.`,
      },
      { status: 429 },
    );
  }

  if (!ctx.profile.diaryPinHash) {
    return NextResponse.json({ unlocked: true });
  }

  const body = await request.json().catch(() => null);
  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'PIN must be at least 4 characters' }, { status: 400 });
  }

  if (!verifyDiaryPin(parsed.data.pin, ctx.profile.diaryPinHash)) {
    return NextResponse.json({ error: 'Incorrect PIN' }, { status: 401 });
  }

  const encryptionKey = ctx.profile.diaryEncryptionSalt
    ? deriveDiaryEncryptionKey(parsed.data.pin, ctx.profile.diaryEncryptionSalt)
    : undefined;

  const token = sealDiarySessionCookie(ctx.userId, encryptionKey, 1800);
  const cookieStore = await cookies();
  cookieStore.set(DIARY_UNLOCK_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 1800,
  });

  return NextResponse.json({ unlocked: true });
}
