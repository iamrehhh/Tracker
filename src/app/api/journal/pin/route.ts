import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext, invalidateUserProfileCache } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import {
  decryptDiaryContent,
  deriveDiaryEncryptionKey,
  encryptDiaryContent,
  extractPlainTextFromTiptap,
  generateEncryptionSalt,
  hashDiaryPin,
  isEncryptedEnvelope,
  sealDiarySessionCookie,
  unsealDiarySessionCookie,
  verifyDiaryPin,
} from '@/lib/crypto/diary';
import { DIARY_UNLOCK_COOKIE } from '../route';

const pinManageSchema = z.object({
  currentPin: z.string().optional(),
  newPin: z.string().min(4).max(64).nullable(),
  encryptAtRest: z.boolean().default(false),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = pinManageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid PIN payload (minimum 4 characters)' },
      { status: 400 },
    );
  }

  const { currentPin, newPin, encryptAtRest } = parsed.data;
  const db = getDb();

  if (ctx.profile.diaryPinHash) {
    if (!currentPin || !verifyDiaryPin(currentPin, ctx.profile.diaryPinHash)) {
      return NextResponse.json({ error: 'Current PIN is incorrect' }, { status: 401 });
    }
  }

  const oldKey =
    ctx.profile.diaryEncryptionSalt && currentPin
      ? deriveDiaryEncryptionKey(currentPin, ctx.profile.diaryEncryptionSalt)
      : undefined;

  const cookieStore = await cookies();

  if (newPin === null) {
    // Removing PIN lock -> decrypt any encrypted entries back to plaintext JSON
    if (oldKey) {
      const entries = await db
        .select()
        .from(schema.journalEntries)
        .where(eq(schema.journalEntries.userId, ctx.userId));
      for (const e of entries) {
        if (e.isEncrypted && isEncryptedEnvelope(e.contentJson)) {
          const dec = decryptDiaryContent(e.contentJson, oldKey);
          await db
            .update(schema.journalEntries)
            .set({
              contentJson: dec,
              contentText: extractPlainTextFromTiptap(dec),
              isEncrypted: false,
              isLocked: false,
            })
            .where(eq(schema.journalEntries.id, e.id));
        }
      }
    }

    await db
      .update(schema.users)
      .set({ diaryPinHash: null, diaryEncryptionSalt: null })
      .where(eq(schema.users.id, ctx.userId));

    invalidateUserProfileCache(ctx.userId);
    cookieStore.delete(DIARY_UNLOCK_COOKIE);
    return NextResponse.json({ hasPinLock: false, encryptionEnabled: false });
  }

  const newPinHash = hashDiaryPin(newPin);
  const newSalt = encryptAtRest ? generateEncryptionSalt() : null;
  const newKey = newSalt ? deriveDiaryEncryptionKey(newPin, newSalt) : undefined;

  // Re-encrypt or decrypt existing entries to match new encryption choice
  const entries = await db
    .select()
    .from(schema.journalEntries)
    .where(eq(schema.journalEntries.userId, ctx.userId));

  for (const e of entries) {
    let plainJson = e.contentJson;
    if (e.isEncrypted && isEncryptedEnvelope(e.contentJson)) {
      if (oldKey) {
        plainJson = decryptDiaryContent(e.contentJson, oldKey);
      } else {
        const token = cookieStore.get(DIARY_UNLOCK_COOKIE)?.value;
        const unsealed = token ? unsealDiarySessionCookie(token, ctx.userId) : { valid: false };
        if (!unsealed.encryptionKey) continue;
        plainJson = decryptDiaryContent(e.contentJson, unsealed.encryptionKey);
      }
    }

    if (newKey) {
      await db
        .update(schema.journalEntries)
        .set({
          contentJson: encryptDiaryContent(plainJson, newKey) as unknown as Record<string, unknown>,
          contentText: null,
          isEncrypted: true,
          isLocked: true,
        })
        .where(eq(schema.journalEntries.id, e.id));
    } else {
      await db
        .update(schema.journalEntries)
        .set({
          contentJson: plainJson,
          contentText: extractPlainTextFromTiptap(plainJson),
          isEncrypted: false,
          isLocked: false,
        })
        .where(eq(schema.journalEntries.id, e.id));
    }
  }

  await db
    .update(schema.users)
    .set({ diaryPinHash: newPinHash, diaryEncryptionSalt: newSalt })
    .where(eq(schema.users.id, ctx.userId));

  invalidateUserProfileCache(ctx.userId);
  const token = sealDiarySessionCookie(ctx.userId, newKey, 1800);
  cookieStore.set(DIARY_UNLOCK_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 1800,
  });

  return NextResponse.json({ hasPinLock: true, encryptionEnabled: Boolean(newSalt) });
}
