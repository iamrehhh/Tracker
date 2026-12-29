'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Target, ShieldCheck, AlertCircle } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

interface LoginCardProps {
  supabaseConfigured: boolean;
}

const ERROR_MESSAGES: Record<string, string> = {
  missing_code: 'Google sign-in did not return an authorization code. Please try again.',
  oauth_failed: 'Google sign-in could not be completed. Please try again.',
  unconfigured: 'Supabase environment variables are not configured yet.',
};

export function LoginCard({ supabaseConfigured }: LoginCardProps) {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const errorCode = searchParams.get('error');
  const nextPath = searchParams.get('next');
  const errorMessage = clientError ?? (errorCode ? (ERROR_MESSAGES[errorCode] ?? 'Sign-in failed.') : null);

  async function handleGoogleSignIn() {
    setClientError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL('/auth/callback', window.location.origin);
      if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
        callbackUrl.searchParams.set('next', nextPath);
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setClientError(error.message);
        setLoading(false);
      }
    } catch (err) {
      setClientError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-8 shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Target className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Aim</h1>
          <p className="text-sm text-muted-foreground">
            Life Vision · Yearly Goals · Daily Execution
          </p>
        </div>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed mb-6">
        A calm, connected system where every daily action updates your yearly progress automatically.
      </p>

      {errorMessage && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!supabaseConfigured && (
        <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-700 dark:text-amber-300">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,
          and <code>DATABASE_URL</code> in <code>.env.local</code>, and enable Google OAuth in your
          Supabase dashboard.
        </div>
      )}

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading || !supabaseConfigured}
        className="w-full min-h-12 flex items-center justify-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm font-medium text-foreground shadow-xs transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            fill="#4285F4"
          />
          <path
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            fill="#34A853"
          />
          <path
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            fill="#FBBC05"
          />
          <path
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            fill="#EA4335"
          />
        </svg>
        <span>{loading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
      </button>

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Google Sign-In only · Private per-user workspace</span>
      </div>
    </div>
  );
}
