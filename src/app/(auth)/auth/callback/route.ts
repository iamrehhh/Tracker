import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ensureUserProfile } from '@/lib/auth/session';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next');

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user || !data.user.email) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const metadata = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof metadata.full_name === 'string'
      ? metadata.full_name
      : typeof metadata.name === 'string'
        ? metadata.name
        : null;
  const avatarUrl =
    typeof metadata.avatar_url === 'string'
      ? metadata.avatar_url
      : typeof metadata.picture === 'string'
        ? metadata.picture
        : null;

  const profile = await ensureUserProfile({
    id: data.user.id,
    email: data.user.email,
    name,
    avatarUrl,
  });

  // Validate relative next path to prevent open redirect
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  const destination = !profile.onboardingCompleted ? '/onboarding' : (safeNext ?? '/today');

  return NextResponse.redirect(`${origin}${destination}`);
}
