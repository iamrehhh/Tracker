import { NextResponse, type NextRequest } from 'next/server';
import { runScheduledDispatch } from '@/lib/services/cron-service';

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const summary = await runScheduledDispatch(new Date());
  return NextResponse.json({ ok: true, summary });
}

export async function POST(request: NextRequest) {
  return GET(request);
}
