import { and, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

export async function getVisionWithHistory(userId: string) {
  const db = getDb();
  const versions = await db
    .select()
    .from(schema.lifeVisions)
    .where(eq(schema.lifeVisions.userId, userId))
    .orderBy(desc(schema.lifeVisions.version));

  const current = versions.find((v) => v.isCurrent) ?? versions[0] ?? null;
  return { current, versions };
}

export async function saveNewVisionVersion(userId: string, text: string) {
  const db = getDb();
  const trimmed = text.trim();

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.lifeVisions)
      .where(eq(schema.lifeVisions.userId, userId))
      .orderBy(desc(schema.lifeVisions.version))
      .limit(1);

    const nextVersion = existing[0] ? existing[0].version + 1 : 1;

    if (existing[0]?.text === trimmed) {
      return existing[0];
    }

    await tx
      .update(schema.lifeVisions)
      .set({ isCurrent: false })
      .where(and(eq(schema.lifeVisions.userId, userId), eq(schema.lifeVisions.isCurrent, true)));

    const [created] = await tx
      .insert(schema.lifeVisions)
      .values({
        userId,
        text: trimmed,
        version: nextVersion,
        isCurrent: true,
      })
      .returning();

    return created;
  });
}
