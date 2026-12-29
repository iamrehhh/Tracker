import { cookies } from 'next/headers';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { unsealDiarySessionCookie } from '@/lib/crypto/diary';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getJournalWorkspaceData } from '@/lib/services/journal-service';
import { DIARY_UNLOCK_COOKIE } from '@/app/api/journal/route';
import { JournalWorkspace } from '@/features/journal/journal-workspace';

export default async function JournalPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { userId, profile } = await requireAuthenticatedContext();
  const sp = await searchParams;
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const dateStr = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayDate;

  const hasPinLock = Boolean(profile.diaryPinHash);
  let unlocked = !hasPinLock;
  let encryptionKey: Buffer | undefined;

  if (hasPinLock) {
    const cookieStore = await cookies();
    const token = cookieStore.get(DIARY_UNLOCK_COOKIE)?.value;
    if (token) {
      const unsealed = unsealDiarySessionCookie(token, userId);
      unlocked = unsealed.valid;
      encryptionKey = unsealed.encryptionKey;
    }
  }

  if (!unlocked) {
    return (
      <JournalWorkspace
        initialLocked={true}
        hasPinLock={hasPinLock}
        encryptionEnabled={Boolean(profile.diaryEncryptionSalt)}
        todayDate={todayDate}
      />
    );
  }

  const data = await getJournalWorkspaceData({
    userId,
    profile,
    dateStr,
    encryptionKey,
  });

  return (
    <JournalWorkspace
      initialLocked={false}
      hasPinLock={hasPinLock}
      encryptionEnabled={Boolean(profile.diaryEncryptionSalt)}
      todayDate={todayDate}
      initialData={data}
    />
  );
}
