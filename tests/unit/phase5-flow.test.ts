import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import { renderToBuffer } from '@react-pdf/renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';
import { setTestDb, type AimDatabase } from '@/lib/db';
import { YearEndReportPdfDocument } from '@/lib/pdf/year-end-pdf';
import {
  exportAllUserDataJson,
  exportTasksAndLogsCsv,
  importUserBackupJson,
  jsonBackupSchema,
} from '@/lib/services/backup-service';
import { getYearEndReportData } from '@/lib/services/year-end-service';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

describe('Phase 5 integration: Year-End Report, PDF Export & JSON/CSV Backup/Import (PGlite)', () => {
  let client: PGlite;
  const userA = '66666666-6666-4666-8666-666666666666';
  const userB = '77777777-7777-4777-8777-777777777777';
  let profileA: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    client = new PGlite();
    const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial_schema.sql');
    await client.exec(fs.readFileSync(migrationPath, 'utf8'));
    const testDb = drizzle(client, { schema }) as unknown as AimDatabase;
    setTestDb(testDb);

    const [createdA] = await testDb
      .insert(schema.users)
      .values({
        id: userA,
        email: 'usera@example.com',
        name: 'User A',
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

    await testDb.insert(schema.users).values({
      id: userB,
      email: 'userb@example.com',
      name: 'User B',
      timezone: 'Asia/Kolkata',
      settings: DEFAULT_USER_SETTINGS,
    });

    profileA = createdA;
  });

  afterAll(async () => {
    setTestDb(undefined);
    await client.close();
  });

  it('generates Year-End Report, renders valid PDF buffer, and exports/imports JSON & CSV cleanly', async () => {
    const db = (await import('@/lib/db')).getDb();

    const [achievedGoal] = await db
      .insert(schema.yearlyGoals)
      .values({
        userId: userA,
        year: 2026,
        title: 'Write 4 essays',
        category: 'learning',
        type: 'measurable',
        targetValue: '4',
        unit: 'essays',
        deadline: '2026-12-31',
      })
      .returning();

    const [task] = await db
      .insert(schema.tasks)
      .values({
        userId: userA,
        goalId: achievedGoal.id,
        title: 'Publish Essay',
        category: 'learning',
        priority: 'high',
        estimatedMinutes: 120,
        contributionValue: '4',
        scheduledDate: '2026-12-16',
        scheduledTime: '09:00',
      })
      .returning();

    await db.insert(schema.taskLogs).values({
      taskId: task.id,
      userId: userA,
      date: '2026-12-16',
      status: 'done',
      completionPercent: 100,
      actualMinutes: 120,
    });

    await db.insert(schema.journalEntries).values({
      userId: userA,
      date: '2026-12-16',
      contentJson: { type: 'doc', content: [] },
      contentText: 'Great writing day.',
      mood: 5,
      tags: ['writing'],
    });

    // 1. Year-End Report
    const report = await getYearEndReportData(userA, 2026, profileA);
    expect(report.goals[0].outcome).toBe('Achieved');
    expect(report.summary.totalTasksCompleted).toBe(1);
    expect(report.summary.totalFocusHours).toBe(2);
    expect(report.moodTrend[0]).toEqual({ month: '2026-12', averageMood: 5 });

    // 2. Render PDF buffer
    const pdfBuffer = await renderToBuffer(
      YearEndReportPdfDocument({ report, userName: 'User A' }),
    );
    expect(pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 3. Export CSV & JSON
    const csv = await exportTasksAndLogsCsv(userA);
    expect(csv).toContain('Publish Essay');
    expect(csv).toContain('Write 4 essays');

    const backupRaw = await exportAllUserDataJson(userA);
    const parsedBackup = jsonBackupSchema.parse(backupRaw);

    // 4. Import into isolated User B -> remaps UUIDs & scopes strictly to User B
    const imported = await importUserBackupJson(userB, parsedBackup);
    expect(imported.goals).toBe(1);
    expect(imported.tasks).toBe(1);
    expect(imported.taskLogs).toBe(1);
    expect(imported.journalEntries).toBe(1);

    const userBGoals = await db
      .select()
      .from(schema.yearlyGoals)
      .where(eq(schema.yearlyGoals.userId, userB));
    expect(userBGoals).toHaveLength(1);
    expect(userBGoals[0].id).not.toBe(achievedGoal.id);
  });
});
