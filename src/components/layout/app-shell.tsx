'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  ClipboardCheck,
  Inbox,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  Settings,
  Sun,
  Target,
  X,
} from 'lucide-react';
import { FocusTimerWidget } from '@/components/layout/focus-timer-widget';
import { GlobalQuickAdd } from '@/components/layout/global-quick-add';
import { NotificationCenter } from '@/components/layout/notification-center';
import { OfflineSyncBanner } from '@/components/layout/offline-sync-banner';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon: typeof CheckSquare;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/today', label: 'Today', icon: CheckSquare },
  { href: '/calendar', label: 'Calendar', icon: Calendar },
  { href: '/habits', label: 'Habits', icon: Repeat },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/goals', label: 'Goals', icon: Target },
  { href: '/vision', label: 'Vision', icon: Compass },
  { href: '/journal', label: 'Journal', icon: BookOpen },
  { href: '/reviews', label: 'Reviews', icon: ClipboardCheck },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_HREFS = ['/today', '/calendar', '/habits', '/journal'];

interface AppShellProps {
  children: ReactNode;
  user: {
    email: string;
    name: string | null;
    avatarUrl: string | null;
    timezone: string;
    todayDate: string;
    pomodoroWorkMinutes: number;
    pomodoroBreakMinutes: number;
  };
}

export function AppShell({ children, user }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  async function handleSignOut() {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  const mobilePrimaryItems = NAV_ITEMS.filter((i) => MOBILE_PRIMARY_HREFS.includes(i.href));
  const mobileMoreItems = NAV_ITEMS.filter((i) => !MOBILE_PRIMARY_HREFS.includes(i.href));

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <GlobalQuickAdd />

      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className={cn(
          'hidden md:flex md:flex-col md:sticky md:top-0 md:h-dvh border-r border-border bg-card transition-[width] duration-200 shrink-0',
          collapsed ? 'md:w-18' : 'md:w-60',
        )}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-border">
          <Link
            href="/today"
            className="flex items-center gap-2.5 font-semibold tracking-tight text-foreground"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
            {!collapsed && <span className="text-lg">Aim</span>}
          </Link>
          <div className="flex items-center gap-1">
            {!collapsed && <NotificationCenter todayDate={user.todayDate} />}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-accent text-accent-foreground border-l-2 border-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  collapsed && 'justify-center px-2',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          {!collapsed && (
            <div className="px-1">
              <FocusTimerWidget
                defaultWorkMinutes={user.pomodoroWorkMinutes}
                defaultBreakMinutes={user.pomodoroBreakMinutes}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className={cn(
              'w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer',
              collapsed && 'justify-center px-2',
            )}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {!collapsed && <span>{resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}</span>}
          </button>

          <div
            className={cn(
              'flex items-center gap-2.5 rounded-xl bg-muted/60 px-2.5 py-2',
              collapsed && 'justify-center',
            )}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary text-xs font-semibold shrink-0">
              {(user.name?.[0] ?? user.email[0] ?? 'A').toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {user.name ?? user.email}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{user.timezone}</p>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-4 border-b border-border bg-card/90 backdrop-blur-xs">
          <Link href="/today" className="flex items-center gap-2 font-semibold">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
            <span>Aim</span>
          </Link>
          <div className="flex items-center gap-1">
            <FocusTimerWidget
              defaultWorkMinutes={user.pomodoroWorkMinutes}
              defaultBreakMinutes={user.pomodoroBreakMinutes}
            />
            <NotificationCenter todayDate={user.todayDate} />
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <OfflineSyncBanner />
          {children}
        </main>
      </div>

      {/* Mobile More Menu Sheet */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/40 flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-border bg-card p-4 pb-20 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <span className="text-sm font-semibold">More Views</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => setMobileMoreOpen(false)}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-medium',
                      active
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border text-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur-xs"
      >
        {mobilePrimaryItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium min-h-14',
                active ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className="flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium min-h-14 text-muted-foreground cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
