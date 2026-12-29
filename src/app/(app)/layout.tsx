import { Suspense, type ReactNode } from 'react';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { AppShell } from '@/components/layout/app-shell';

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  const { profile } = await requireAuthenticatedContext();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);

  return (
    <AppShell
      user={{
        email: profile.email,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        timezone: profile.timezone,
        todayDate,
        pomodoroWorkMinutes: profile.settings.pomodoroWorkMinutes,
        pomodoroBreakMinutes: profile.settings.pomodoroBreakMinutes,
      }}
    >
      {children}
    </AppShell>
  );
}

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-background text-sm text-muted-foreground">
          Loading your workspace...
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
