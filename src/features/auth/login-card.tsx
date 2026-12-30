'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Check, Loader2, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogo } from '@/components/shared/brand-logo';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

interface LoginCardProps {
  supabaseConfigured: boolean;
}

const ERROR_MESSAGES: Record<string, string> = {
  missing_code: 'Google sign-in did not return an authorization code. Please try again.',
  oauth_failed: 'Google sign-in could not be completed. Please try again.',
  unconfigured: 'Supabase environment variables are not configured yet.',
};

const ASSURANCES = [
  { icon: ShieldCheck, text: 'Google Sign-In only — no passwords stored' },
  { icon: Lock, text: 'Isolated per-user workspace with row-level security' },
  { icon: Sparkles, text: 'Optional PIN-encrypted personal journal' },
];

export function LoginCard({ supabaseConfigured }: LoginCardProps) {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const errorCode = searchParams.get('error');
  const nextPath = searchParams.get('next');
  const errorMessage =
    clientError ?? (errorCode ? (ERROR_MESSAGES[errorCode] ?? 'Sign-in failed.') : null);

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
    <div className="relative rounded-[28px] border border-border/80 bg-card/90 p-8 sm:p-10 shadow-[0_24px_60px_-30px_rgba(15,118,110,0.22),0_4px_16px_-6px_rgba(17,24,22,0.06)] dark:shadow-[0_28px_70px_-28px_rgba(0,0,0,0.75)] backdrop-blur-xl">
      {/* Subtle top specular accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-primary/35 to-transparent"
      />

      {/* Brand header visible on mobile / compact screens */}
      <div className="lg:hidden mb-7">
        <BrandLogo size="md" />
      </div>

      <div className="space-y-2 mb-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-primary">
          Personal Workspace
        </p>
        <h1 className="font-brand text-3xl sm:text-[2.15rem] font-semibold tracking-[-0.025em] leading-[1.12] text-foreground">
          Welcome <span className="italic font-medium text-primary">back</span>
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed pt-0.5">
          Sign in to pick up where you left off across your goals, daily focus, and reflections.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!supabaseConfigured && (
        <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,
          and <code>DATABASE_URL</code> in <code>.env.local</code>, and enable Google OAuth in your
          Supabase dashboard.
        </div>
      )}

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading || !supabaseConfigured}
        className="group relative w-full h-13 flex items-center justify-center gap-3 rounded-2xl border border-border bg-background px-5 text-sm font-medium text-foreground shadow-[0_2px_8px_-2px_rgba(17,24,22,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-accent/50 hover:shadow-[0_12px_28px_-14px_rgba(15,118,110,0.35)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer"
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <svg
            className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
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
        )}
        <span>{loading ? 'Redirecting to Google…' : 'Continue with Google'}</span>
      </button>

      <div className="my-7 flex items-center gap-3">
        <div className="h-px flex-1 bg-border/80" />
        <span className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground/80">
          Private &amp; Secure
        </span>
        <div className="h-px flex-1 bg-border/80" />
      </div>

      <ul className="space-y-3">
        {ASSURANCES.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="leading-snug">{text}</span>
          </li>
        ))}
      </ul>

      {/* Compact mobile hierarchy note */}
      <div className="lg:hidden mt-7 pt-5 border-t border-border/70 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>Vision · Yearly Goals · Habits · Journal</span>
      </div>
    </div>
  );
}
