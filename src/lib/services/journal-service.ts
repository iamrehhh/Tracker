import { and, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import {
  decryptDiaryContent,
  encryptDiaryContent,
  extractPlainTextFromTiptap,
  isEncryptedEnvelope,
} from '@/lib/crypto/diary';
import { getDayPlannerData } from './task-service';
import type { UserProfile } from '@/lib/auth/session';

export interface DecryptedJournalEntry {
  id: string;
  date: string;
  contentJson: Record<string, unknown>;
  contentText: string;
  mood: number | null;
  tags: string[];
  isEncrypted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function hydrateEntry(
  row: typeof schema.journalEntries.$inferSelect,
  encryptionKey?: Buffer,
): DecryptedJournalEntry {
  let contentJson = row.contentJson;
  let contentText = row.contentText ?? '';

  if (row.isEncrypted && isEncryptedEnvelope(row.contentJson)) {
    if (encryptionKey) {
      contentJson = decryptDiaryContent(row.contentJson, encryptionKey);
      contentText = extractPlainTextFromTiptap(contentJson);
    } else {
      contentJson = { type: 'doc', content: [] };
      contentText = '';
    }
  } else if (!contentText) {
    contentText = extractPlainTextFromTiptap(contentJson);
  }

  return {
    id: row.id,
    date: row.date,
    contentJson,
    contentText,
    mood: row.mood,
    tags: row.tags ?? [],
    isEncrypted: row.isEncrypted,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getJournalWorkspaceData(params: {
  userId: string;
  profile: UserProfile;
  dateStr: string;
  query?: string;
  moodFilter?: number;
  tagFilter?: string;
  encryptionKey?: Buffer;
}) {
  const { userId, profile, dateStr, query, moodFilter, tagFilter, encryptionKey } = params;
  const db = getDb();

  const [allRows, dayPlanner, existingReview] = await Promise.all([
    db
      .select()
      .from(schema.journalEntries)
      .where(eq(schema.journalEntries.userId, userId))
      .orderBy(desc(schema.journalEntries.date)),
    getDayPlannerData(userId, dateStr, profile),
    db
      .select()
      .from(schema.reviews)
      .where(
        and(
          eq(schema.reviews.userId, userId),
          eq(schema.reviews.type, 'daily'),
          eq(schema.reviews.periodStart, dateStr),
        ),
      )
      .limit(1),
  ]);

  const hydrated = allRows.map((r) => hydrateEntry(r, encryptionKey));
  const currentEntry = hydrated.find((e) => e.date === dateStr) ?? null;

  const qLower = query?.trim().toLowerCase() ?? '';
  const filteredEntries = hydrated.filter((e) => {
    if (moodFilter && e.mood !== moodFilter) return false;
    if (tagFilter && !e.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())) {
      return false;
    }
    if (qLower) {
      const inText = e.contentText.toLowerCase().includes(qLower);
      const inTags = e.tags.some((t) => t.toLowerCase().includes(qLower));
      if (!inText && !inTags) return false;
    }
    return true;
  });

  // "On this day": entries from earlier years (same MM-DD) or earlier months (same DD)
  const targetMmDd = dateStr.slice(5);
  const targetDd = dateStr.slice(8);
  const onThisDay = hydrated.filter((e) => {
    if (e.date >= dateStr) return false;
    return e.date.slice(5) === targetMmDd || e.date.slice(8) === targetDd;
  });

  const allTags = Array.from(new Set(hydrated.flatMap((e) => e.tags))).sort();

  return {
    date: dateStr,
    entry: currentEntry,
    entries: filteredEntries,
    onThisDay: onThisDay.slice(0, 10),
    allTags,
    linkedReview: {
      stats: dayPlanner.stats,
      reflectionAnswers: existingReview[0]?.reflectionAnswers ?? {
        whatWentWell: '',
        whatToImprove: '',
      },
      tasksSummary: dayPlanner.tasks.map((t) => ({
        title: t.task.title,
        status: t.effectiveStatus,
        goalTitle: t.goalTitle,
      })),
    },
  };
}

export async function upsertJournalEntry(params: {
  userId: string;
  dateStr: string;
  contentJson: Record<string, unknown>;
  mood: number | null;
  tags: string[];
  encryptAtRest: boolean;
  encryptionKey?: Buffer;
}) {
  const { userId, dateStr, contentJson, mood, tags, encryptAtRest, encryptionKey } = params;
  const db = getDb();

  const normalizedTags = Array.from(
    new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
  ).slice(0, 20);

  let storedJson: Record<string, unknown> = contentJson;
  let storedText: string | null = extractPlainTextFromTiptap(contentJson);
  let isEncrypted = false;

  if (encryptAtRest && encryptionKey) {
    storedJson = encryptDiaryContent(contentJson, encryptionKey) as unknown as Record<
      string,
      unknown
    >;
    storedText = null;
    isEncrypted = true;
  }

  const [saved] = await db
    .insert(schema.journalEntries)
    .values({
      userId,
      date: dateStr,
      contentJson: storedJson,
      contentText: storedText,
      isEncrypted,
      mood,
      tags: normalizedTags,
      isLocked: isEncrypted,
    })
    .onConflictDoUpdate({
      target: [schema.journalEntries.userId, schema.journalEntries.date],
      set: {
        contentJson: storedJson,
        contentText: storedText,
        isEncrypted,
        mood,
        tags: normalizedTags,
        isLocked: isEncrypted,
      },
    })
    .returning();

  return hydrateEntry(saved, encryptionKey);
}
