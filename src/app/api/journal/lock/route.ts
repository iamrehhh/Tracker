import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { DIARY_UNLOCK_COOKIE } from '../route';

export async function POST() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const cookieStore = await cookies();
  cookieStore.delete(DIARY_UNLOCK_COOKIE);
  return NextResponse.json({ locked: true });
}
