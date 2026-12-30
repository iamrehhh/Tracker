import { NextResponse } from 'next/server';
import { getSupabaseEnv } from '@/lib/supabase/config';

export async function GET() {
  const { isConfigured } = getSupabaseEnv();
  return NextResponse.json({
    ok: true,
    app: 'gotracky',
    supabaseConfigured: isConfigured,
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    timestamp: new Date().toISOString(),
  });
}
