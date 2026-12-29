import { Suspense } from 'react';
import { LoginCard } from '@/features/auth/login-card';
import { getSupabaseEnv } from '@/lib/supabase/config';

export default function LoginPage() {
  const { isConfigured } = getSupabaseEnv();

  return (
    <main className="min-h-dvh flex items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md">
        <Suspense
          fallback={
            <div className="rounded-2xl border border-border bg-card p-8 shadow-sm animate-pulse h-80" />
          }
        >
          <LoginCard supabaseConfigured={isConfigured} />
        </Suspense>
      </div>
    </main>
  );
}
