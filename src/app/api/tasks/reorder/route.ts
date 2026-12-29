import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const reorderSchema = z.object({
  orderedTaskIds: z.array(z.string().uuid()).min(1).max(200),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reorder payload' }, { status: 400 });
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    for (let i = 0; i < parsed.data.orderedTaskIds.length; i += 1) {
      await tx
        .update(schema.tasks)
        .set({ sortOrder: i })
        .where(
          and(
            eq(schema.tasks.id, parsed.data.orderedTaskIds[i]),
            eq(schema.tasks.userId, ctx.userId),
          ),
        );
    }
  });

  return NextResponse.json({ ok: true });
}
