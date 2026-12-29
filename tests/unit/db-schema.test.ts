import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as schema from '@/lib/db/schema';

describe('database schema & audit trail (PGlite PostgreSQL)', () => {
  it('applies generated Drizzle SQL migration and persists goals, tasks, logs, and audits', async () => {
    const client = new PGlite();
    const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial_schema.sql');
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');
    await client.exec(sqlContent);

    const db = drizzle(client, { schema });
    const userId = '11111111-1111-4111-8111-111111111111';

    await db.insert(schema.users).values({
      id: userId,
      email: 'test@example.com',
      name: 'Test User',
      timezone: 'Asia/Kolkata',
    });

    const [goal] = await db
      .insert(schema.yearlyGoals)
      .values({
        userId,
        year: 2026,
        title: 'Read 12 books',
        category: 'learning',
        type: 'measurable',
        targetValue: '12',
        unit: 'books',
        deadline: '2026-12-31',
      })
      .returning();

    const [task] = await db
      .insert(schema.tasks)
      .values({
        userId,
        goalId: goal.id,
        title: 'Read 1 book',
        category: 'learning',
        priority: 'high',
        estimatedMinutes: 60,
        contributionValue: '1',
        scheduledDate: '2026-12-16',
      })
      .returning();

    const [log] = await db
      .insert(schema.taskLogs)
      .values({
        taskId: task.id,
        userId,
        date: '2026-12-16',
        status: 'done',
        completionPercent: 100,
        actualMinutes: 55,
      })
      .returning();

    await db.insert(schema.taskLogAudits).values({
      taskLogId: log.id,
      userId,
      changedBy: userId,
      previousState: { status: 'pending', completionPercent: 0 },
      newState: { status: 'done', completionPercent: 100 },
      reason: 'Completed during evening reading',
    });

    const audits = await db
      .select()
      .from(schema.taskLogAudits)
      .where(eq(schema.taskLogAudits.taskLogId, log.id));

    expect(audits).toHaveLength(1);
    expect(audits[0].newState).toEqual({ status: 'done', completionPercent: 100 });

    await client.close();
  });
});
