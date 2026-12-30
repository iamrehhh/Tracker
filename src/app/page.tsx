import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getSupabaseEnv } from '@/lib/supabase/config';

async function HomeRedirect() {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    redirect('/login');
  }
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect('/login');
  }
  if (!ctx.profile.onboardingCompleted) {
    redirect('/onboarding');
  }
  redirect('/today');
  return null;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-background text-sm text-muted-foreground">
          Opening Go Tracky...
        </div>
      }
    >
      <HomeRedirect />
    </Suspense>
  );
}
