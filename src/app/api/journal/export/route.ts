import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { unsealDiarySessionCookie } from '@/lib/crypto/diary';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getJournalWorkspaceData } from '@/lib/services/journal-service';
import { DIARY_UNLOCK_COOKIE } from '../route';

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let encryptionKey: Buffer | undefined;
  if (ctx.profile.diaryPinHash) {
    const cookieStore = await cookies();
    const token = cookieStore.get(DIARY_UNLOCK_COOKIE)?.value;
    const unsealed = token ? unsealDiarySessionCookie(token, ctx.userId) : { valid: false };
    if (!unsealed.valid) {
      return NextResponse.json({ error: 'Diary is locked' }, { status: 423 });
    }
    encryptionKey = unsealed.encryptionKey;
  }

  const format = request.nextUrl.searchParams.get('format') === 'markdown' ? 'markdown' : 'json';
  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );

  const data = await getJournalWorkspaceData({
    userId: ctx.userId,
    profile: ctx.profile,
    dateStr: todayStr,
    encryptionKey,
  });

  if (format === 'markdown') {
    const md = data.entries
      .map(
        (e) =>
          `# ${e.date}${e.mood ? ` (Mood: ${e.mood}/5)` : ''}\n${
            e.tags.length > 0 ? `Tags: ${e.tags.join(', ')}\n` : ''
          }\n${e.contentText}\n`,
      )
      .join('\n---\n\n');

    return new NextResponse(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="gotracky-journal-${todayStr}.md"`,
      },
    });
  }

  return new NextResponse(JSON.stringify(data.entries, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="gotracky-journal-${todayStr}.json"`,
    },
  });
}
