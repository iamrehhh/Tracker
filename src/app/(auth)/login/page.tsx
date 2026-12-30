import { Suspense } from 'react';
import { ArrowRight, Check, Compass, Flame, Lock, Target } from 'lucide-react';
import { BrandLogo } from '@/components/shared/brand-logo';
import { LoginCard } from '@/features/auth/login-card';
import { LoginThemeToggle } from '@/features/auth/login-theme-toggle';
import { getSupabaseEnv } from '@/lib/supabase/config';

export default function LoginPage() {
  const { isConfigured } = getSupabaseEnv();

  return (
    <main className="relative min-h-dvh overflow-hidden bg-background flex flex-col">
      {/* Ambient background washes */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-32 -left-32 h-[34rem] w-[34rem] rounded-full bg-teal-500/[0.08] blur-3xl dark:bg-teal-400/[0.08]" />
        <div className="absolute -bottom-40 -right-24 h-[36rem] w-[36rem] rounded-full bg-emerald-600/[0.07] blur-3xl dark:bg-emerald-400/[0.06]" />
        <div
          className="absolute inset-0 opacity-[0.35] dark:opacity-[0.18]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--foreground) 11%, transparent) 1px, transparent 0)',
            backgroundSize: '28px 28px',
            maskImage: 'radial-gradient(ellipse 75% 70% at 50% 45%, black 20%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 75% 70% at 50% 45%, black 20%, transparent 100%)',
          }}
        />
      </div>

      {/* Minimal top-right theme switcher */}
      <div className="fixed top-5 right-5 z-20">
        <LoginThemeToggle />
      </div>

      <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left editorial showcase (desktop) */}
          <section
            aria-label="About Go Tracky"
            className="hidden lg:flex lg:col-span-7 relative flex-col justify-between overflow-hidden rounded-[32px] p-10 xl:p-12 text-white shadow-[0_30px_80px_-34px_rgba(6,78,59,0.65)]"
            style={{
              background:
                'linear-gradient(145deg, #0b3b36 0%, #0f5f57 48%, #07332e 100%)',
            }}
          >
            {/* Inner lighting & architectural hairline grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 65% 50% at 85% 15%, rgba(94,234,212,0.22), transparent 65%), radial-gradient(ellipse 55% 45% at 10% 90%, rgba(16,185,129,0.16), transparent 65%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.14]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.28) 1px, transparent 1px)',
                backgroundSize: '48px 48px',
                maskImage:
                  'radial-gradient(ellipse 80% 75% at 50% 40%, black 15%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 80% 75% at 50% 40%, black 15%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[32px] ring-1 ring-inset ring-white/15"
            />

            {/* Top brand mark */}
            <div className="relative z-10 flex items-center justify-between">
              <BrandLogo size="md" tone="inverted" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-[11px] font-medium tracking-wide text-teal-100/90 backdrop-blur-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-300" />
                Calm Productivity
              </span>
            </div>

            {/* Hero copy & product preview card */}
            <div className="relative z-10 my-8 space-y-8">
              <div className="space-y-4 max-w-lg">
                <h2 className="font-brand text-4xl xl:text-[2.75rem] font-medium tracking-[-0.025em] leading-[1.09] text-white">
                  Turn quiet <span className="italic text-teal-200">intentions</span>
                  <br />
                  into measurable <span className="italic text-teal-200">progress.</span>
                </h2>
                <p className="text-sm xl:text-[15px] leading-relaxed text-teal-50/75 max-w-md">
                  Connect your Life Vision, Yearly Resolutions, Daily Habits, and encrypted Journal
                  in one serene system that updates itself as you move.
                </p>
              </div>

              {/* Tasteful glassmorphic workspace preview */}
              <div className="rounded-2xl border border-white/14 bg-white/[0.07] p-5 backdrop-blur-md shadow-[0_18px_45px_-20px_rgba(0,0,0,0.45)]">
                {/* Connected hierarchy strip */}
                <div className="flex flex-wrap items-center gap-2 pb-4 mb-4 border-b border-white/10 text-[11px] font-medium text-teal-100/85">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1">
                    <Compass className="h-3 w-3 text-teal-200" aria-hidden="true" />
                    Life Vision
                  </span>
                  <ArrowRight className="h-3 w-3 text-teal-200/60" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1">
                    <Target className="h-3 w-3 text-teal-200" aria-hidden="true" />
                    Yearly Goal
                  </span>
                  <ArrowRight className="h-3 w-3 text-teal-200/60" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-300/20 px-2.5 py-1 text-teal-100 ring-1 ring-inset ring-teal-200/25">
                    Today&apos;s Focus
                  </span>
                </div>

                <div className="flex items-center gap-5">
                  {/* Progress ring */}
                  <div className="relative h-20 w-20 shrink-0">
                    <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="6.5"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        fill="none"
                        stroke="url(#login-ring-grad)"
                        strokeWidth="6.5"
                        strokeLinecap="round"
                        strokeDasharray="201.06"
                        strokeDashoffset="44.23"
                      />
                      <defs>
                        <linearGradient id="login-ring-grad" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#ccfbf1" />
                          <stop offset="100%" stopColor="#2dd4bf" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-lg font-semibold leading-none tracking-tight text-white">
                        78%
                      </span>
                      <span className="mt-0.5 text-[9px] uppercase tracking-wider text-teal-100/70">
                        On track
                      </span>
                    </div>
                  </div>

                  {/* Checklist preview */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 text-white/95 font-medium truncate">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-300/90 text-[#063a33]">
                          <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                        </span>
                        Deep focus sprint · 45m
                      </span>
                      <span className="text-[11px] tabular-nums text-teal-200/80 shrink-0">
                        +1.0
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 text-white/95 font-medium truncate">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-300/90 text-[#063a33]">
                          <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                        </span>
                        Read 20 pages
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-teal-200/90 shrink-0">
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        14d
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 text-teal-50/65 truncate">
                        <span className="h-4 w-4 shrink-0 rounded-full border border-white/30" />
                        Evening review &amp; reflection
                      </span>
                      <span className="text-[11px] text-teal-100/50 shrink-0">9:00 PM</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom quiet feature footer */}
            <div className="relative z-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-teal-100/70">
              <span className="inline-flex items-center gap-1.5">
                <Target className="h-3.5 w-3.5 text-teal-300/90" aria-hidden="true" />
                Auto-calculated progress
              </span>
              <span aria-hidden="true" className="text-white/25">
                •
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-teal-300/90" aria-hidden="true" />
                Habit &amp; execution streaks
              </span>
              <span aria-hidden="true" className="text-white/25">
                •
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-teal-300/90" aria-hidden="true" />
                Private &amp; encrypted
              </span>
            </div>
          </section>

          {/* Right sign-in panel */}
          <section className="lg:col-span-5 flex flex-col justify-center">
            <div className="w-full max-w-md mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-[28px] border border-border bg-card p-10 shadow-sm animate-pulse h-[27rem]" />
                }
              >
                <LoginCard supabaseConfigured={isConfigured} />
              </Suspense>
              <p className="mt-5 text-center text-[11px] text-muted-foreground/80">
                Go Tracky · Designed for calm, intentional progress
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
