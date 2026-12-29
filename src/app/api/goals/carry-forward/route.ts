import { and, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const carryForwardSchema = z.object({
  fromYear: z.number().int().min(2020).max(2100),
  goalIds: z.array(z.string().uuid()).min(1).max(50),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = carryForwardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid carry-forward payload' }, { status: 400 });
  }

  const { fromYear, goalIds } = parsed.data;
  const targetYear = fromYear + 1;
  const db = getDb();

  const [sourceGoals, existingNextYear] = await Promise.all([
    db
      .select()
      .from(schema.yearlyGoals)
      .where(
        and(
          eq(schema.yearlyGoals.userId, ctx.userId),
          eq(schema.yearlyGoals.year, fromYear),
          inArray(schema.yearlyGoals.id, goalIds),
        ),
      ),
    db
      .select({ carriedFromGoalId: schema.yearlyGoals.carriedFromGoalId })
      .from(schema.yearlyGoals)
      .where(and(eq(schema.yearlyGoals.userId, ctx.userId), eq(schema.yearlyGoals.year, targetYear))),
  ]);

  const alreadyCarried = new Set(
    existingNextYear.map((g) => g.carriedFromGoalId).filter((id): id is string => Boolean(id)),
  );

  let createdCount = 0;
  for (const g of sourceGoals) {
    if (alreadyCarried.has(g.id)) continue;
    await db.insert(schema.yearlyGoals).values({
      userId: ctx.userId,
      year: targetYear,
      title: g.title,
      description: g.description,
      category: g.category,
      type: g.type,
      targetValue: g.targetValue,
      unit: g.unit,
      targetFrequency: g.targetFrequency,
      achievementRule: g.achievementRule,
      deadline: `${targetYear}-12-31`,
      status: 'active',
      priority: g.priority,
      carriedFromGoalId: g.id,
    });
    createdCount += 1;
  }

  return NextResponse.json({ ok: true, targetYear, createdCount });
}
