import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getVisionWithHistory, saveNewVisionVersion } from '@/lib/services/vision-service';

const visionSchema = z.object({
  text: z.string().trim().min(3, 'Vision text must be at least 3 characters').max(10000),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const data = await getVisionWithHistory(ctx.userId);
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = visionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid vision text', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const saved = await saveNewVisionVersion(ctx.userId, parsed.data.text);
  return NextResponse.json({ vision: saved }, { status: 201 });
}
