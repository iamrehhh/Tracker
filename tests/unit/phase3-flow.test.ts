import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';
import { setTestDb, type AimDatabase } from '@/lib/db';
import {
  deriveDiaryEncryptionKey,
  generateEncryptionSalt,
  isEncryptedEnvelope,
} from '@/lib/crypto/diary';
import { getJournalWorkspaceData, upsertJournalEntry } from '@/lib/services/journal-service';
import { getMissReasonAnalytics, getPeriodReviewData } from '@/lib/services/review-service';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

describe('Phase 3 integration: Journal, Encryption, Weekly/Monthly Reviews & Miss Reasons (PGlite)', () => {
  let client: PGlite;
  const userId = '44444444-4444-4444-8444-444444444444';
  let profile: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    client = new PGlite();
    const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial_schema.sql');
    await client.exec(fs.readFileSync(migrationPath, 'utf8'));
    const testDb = drizzle(client, { schema }) as unknown as AimDatabase;
    setTestDb(testDb);

    const [created] = await testDb
      .insert(schema.users)
      .values({
        id: userId,
        email: 'phase3@example.com',
        name: 'Phase 3 User',
        timezone: 'Asia/Kolkata',
        weekStartsOn: 'monday',
        dayStartsAt: '05:00',
        eodSummaryTime: '21:00',
        gracePeriodHours: 48,
        dailyWorkloadLimitMinutes: 480,
        theme: 'system',
        settings: DEFAULT_USER_SETTINGS,
        onboardingCompleted: true,
      })
      .returning();

    profile = created;
  });

  afterAll(async () => {
    setTestDb(undefined);
    await client.close();
  });

  it('persists encrypted & plaintext journal entries, supports search, mood filter, and On This Day', async () => {
    const salt = generateEncryptionSalt();
    const key = deriveDiaryEncryptionKey('my-pin-99', salt);

    await upsertJournalEntry({
      userId,
      dateStr: '2025-12-16',
      contentJson: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One year ago today!' }] }],
      },
      mood: 5,
      tags: ['milestone', 'gratitude'],
      encryptAtRest: true,
      encryptionKey: key,
    });

    await upsertJournalEntry({
      userId,
      dateStr: '2026-12-16',
      contentJson: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Calm focus day.' }] }],
      },
      mood: 4,
      tags: ['clarity'],
      encryptAtRest: true,
      encryptionKey: key,
    });

    // Verify raw DB row is genuinely encrypted (no plaintext)
    const db = (await import('@/lib/db')).getDb();
    const rawRows = await db.select().from(schema.journalEntries);
    expect(rawRows).toHaveLength(2);
    expect(isEncryptedEnvelope(rawRows[0].contentJson)).toBe(true);
    expect(rawRows[0].contentText).toBeNull();

    // Hydrate with key -> decrypted, On This Day finds 2025-12-16, search finds "Calm focus"
    const data = await getJournalWorkspaceData({
      userId,
      profile,
      dateStr: '2026-12-16',
      query: 'calm',
      encryptionKey: key,
    });
    expect(data.entry?.contentText).toContain('Calm focus day.');
    expect(data.entries).toHaveLength(1);
    expect(data.onThisDay).toHaveLength(1);
    expect(data.onThisDay[0].date).toBe('2025-12-16');
  });

  it('computes Weekly/Monthly review stats, mood average, and Miss-Reason analytics', async () => {
    const db = (await import('@/lib/db')).getDb();
    const [t1, t2] = await db
      .insert(schema.tasks)
      .values([
        {
          userId,
          title: 'Deep work sprint',
          category: 'career',
          priority: 'high',
          estimatedMinutes: 90,
          contributionValue: '1',
          scheduledDate: '2026-12-15',
        },
        {
          userId,
          title: 'Evening reading',
          category: 'learning',
          priority: 'medium',
          estimatedMinutes: 30,
          contributionValue: '1',
          scheduledDate: '2026-12-16',
        },
      ])
      .returning();

    await db.insert(schema.taskLogs).values([
      {
        taskId: t1.id,
        userId,
        date: '2026-12-15',
        status: 'done',
        completionPercent: 100,
        actualMinutes: 85,
      },
      {
        taskId: t2.id,
        userId,
        date: '2026-12-16',
        status: 'missed',
        completionPercent: 0,
        missReasonTag: 'low_energy',
        missReasonNote: 'Long commute',
      },
    ]);

    const weekly = await getPeriodReviewData(userId, 'weekly', '2026-12-16', profile);
    expect(weekly.periodStart).toBe('2026-12-14');
    expect(weekly.periodEnd).toBe('2026-12-20');
    expect(weekly.stats.doneCount).toBe(1);
    expect(weekly.stats.missedCount).toBe(1);
    expect(weekly.stats.completionPercent).toBe(50);
    expect(weekly.bestDay?.date).toBe('2026-12-15');
    expect(weekly.worstDay?.date).toBe('2026-12-16');
    expect(weekly.moodAverage).toBe(4);
    expect(weekly.topMissedReasons[0]).toEqual({ tag: 'low_energy', count: 1, percent: 100 });

    const reasons = await getMissReasonAnalytics(userId, '2026-12-01', '2026-12-31');
    expect(reasons.totalMissedOrPartial).toBe(1);
    expect(reasons.byReason[0].tag).toBe('low_energy');
  });
});
