import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';

const createInboxSchema = z.object({
  text: z.string().trim().min(1).max(400),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const items = await db
    .select()
    .from(schema.inboxItems)
    .where(eq(schema.inboxItems.userId, ctx.userId))
    .orderBy(desc(schema.inboxItems.createdAt));

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createInboxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid inbox item' }, { status: 400 });
  }

  const db = getDb();
  const [created] = await db
    .insert(schema.inboxItems)
    .values({
      userId: ctx.userId,
      text: parsed.data.text,
      dueDate: parsed.data.dueDate ?? null,
    })
    .returning();

  return NextResponse.json({ item: created }, { status: 201 });
}
