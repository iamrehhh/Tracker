import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { unsealDiarySessionCookie } from '@/lib/crypto/diary';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getJournalWorkspaceData, upsertJournalEntry } from '@/lib/services/journal-service';

export const DIARY_UNLOCK_COOKIE = 'aim_diary_unlock';

const saveJournalSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contentJson: z.record(z.string(), z.unknown()),
  mood: z.number().int().min(1).max(5).nullable(),
  tags: z.array(z.string().max(40)).max(20).default([]),
});

async function resolveDiaryAccess(userId: string, hasPinLock: boolean) {
  if (!hasPinLock) {
    return { unlocked: true, encryptionKey: undefined };
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(DIARY_UNLOCK_COOKIE)?.value;
  if (!token) {
    return { unlocked: false, encryptionKey: undefined };
  }
  const unsealed = unsealDiarySessionCookie(token, userId);
  return { unlocked: unsealed.valid, encryptionKey: unsealed.encryptionKey };
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const hasPinLock = Boolean(ctx.profile.diaryPinHash);
  const access = await resolveDiaryAccess(ctx.userId, hasPinLock);
  if (!access.unlocked) {
    return NextResponse.json({ locked: true, hasPinLock: true }, { status: 423 });
  }

  const sp = request.nextUrl.searchParams;
  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const dateParam = sp.get('date');
  const dateStr = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayStr;
  const query = sp.get('q') ?? undefined;
  const moodParam = sp.get('mood');
  const moodFilter = moodParam ? Number(moodParam) : undefined;
  const tagFilter = sp.get('tag') ?? undefined;

  const data = await getJournalWorkspaceData({
    userId: ctx.userId,
    profile: ctx.profile,
    dateStr,
    query,
    moodFilter: moodFilter && !Number.isNaN(moodFilter) ? moodFilter : undefined,
    tagFilter: tagFilter || undefined,
    encryptionKey: access.encryptionKey,
  });

  return NextResponse.json({
    locked: false,
    hasPinLock,
    encryptionEnabled: Boolean(ctx.profile.diaryEncryptionSalt),
    ...data,
  });
}

export async function PUT(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const hasPinLock = Boolean(ctx.profile.diaryPinHash);
  const access = await resolveDiaryAccess(ctx.userId, hasPinLock);
  if (!access.unlocked) {
    return NextResponse.json({ error: 'Diary is locked' }, { status: 423 });
  }

  const body = await request.json().catch(() => null);
  const parsed = saveJournalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid journal payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const saved = await upsertJournalEntry({
    userId: ctx.userId,
    dateStr: parsed.data.date,
    contentJson: parsed.data.contentJson,
    mood: parsed.data.mood,
    tags: parsed.data.tags,
    encryptAtRest: Boolean(ctx.profile.diaryEncryptionSalt),
    encryptionKey: access.encryptionKey,
  });

  return NextResponse.json({ entry: saved });
}
