'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { Award, Database, Download, Save, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import type { UserProfile } from '@/lib/auth/session';
import { THEMES, WEEK_STARTS, type ThemePreference, type WeekStart } from '@/types/domain';

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

function getTimezones(): string[] {
  try {
    const supported = Intl.supportedValuesOf('timeZone');
    return Array.from(new Set(['Asia/Kolkata', ...supported]));
  } catch {
    return COMMON_TIMEZONES;
  }
}

export function SettingsForm({ initialProfile }: { initialProfile: UserProfile }) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const timezones = getTimezones();

  const [name, setName] = useState(initialProfile.name ?? '');
  const [timezone, setTimezone] = useState(initialProfile.timezone);
  const [weekStartsOn, setWeekStartsOn] = useState<WeekStart>(initialProfile.weekStartsOn);
  const [dayStartsAt, setDayStartsAt] = useState(initialProfile.dayStartsAt);
  const [eodSummaryTime, setEodSummaryTime] = useState(initialProfile.eodSummaryTime);
  const [gracePeriodHours, setGracePeriodHours] = useState(String(initialProfile.gracePeriodHours));
  const [workloadLimitHours, setWorkloadLimitHours] = useState(
    String(Math.round((initialProfile.dailyWorkloadLimitMinutes / 60) * 10) / 10),
  );
  const [themePref, setThemePref] = useState<ThemePreference>(initialProfile.theme);
  const [emailReminders, setEmailReminders] = useState(initialProfile.settings.emailReminders);
  const [pushReminders, setPushReminders] = useState(initialProfile.settings.pushReminders);
  const [eodEmailSummary, setEodEmailSummary] = useState(initialProfile.settings.eodEmailSummary);
  const [eodPushSummary, setEodPushSummary] = useState(initialProfile.settings.eodPushSummary);
  const [pomodoroWork, setPomodoroWork] = useState(
    String(initialProfile.settings.pomodoroWorkMinutes ?? 25),
  );
  const [pomodoroBreak, setPomodoroBreak] = useState(
    String(initialProfile.settings.pomodoroBreakMinutes ?? 5),
  );
  const [gamificationEnabled, setGamificationEnabled] = useState(
    initialProfile.settings.gamificationEnabled ?? true,
  );

  const [saving, setSaving] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          timezone,
          weekStartsOn,
          dayStartsAt,
          eodSummaryTime,
          gracePeriodHours: Number(gracePeriodHours) || 48,
          dailyWorkloadLimitMinutes: Math.max(60, Math.round((Number(workloadLimitHours) || 8) * 60)),
          theme: themePref,
          settings: {
            emailReminders,
            pushReminders,
            eodEmailSummary,
            eodPushSummary,
            pomodoroWorkMinutes: Math.min(120, Math.max(5, Number(pomodoroWork) || 25)),
            pomodoroBreakMinutes: Math.min(60, Math.max(1, Number(pomodoroBreak) || 5)),
            gamificationEnabled,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Failed to save settings');
        return;
      }
      setTheme(themePref);
      toast.success('Settings saved');
      router.refresh();
    } catch {
      toast.error('Network error while saving settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadDemo() {
    setLoadingDemo(true);
    try {
      const res = await fetch('/api/demo', { method: 'POST' });
      if (!res.ok) {
        toast.error('Failed to load demo data');
        return;
      }
      toast.success('Demo vision, goals, and tasks added');
      router.refresh();
    } catch {
      toast.error('Network error while loading demo data');
    } finally {
      setLoadingDemo(false);
    }
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch('/api/import/json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error ?? 'Invalid JSON backup');
        return;
      }
      toast.success(
        `Imported ${result.imported.goals} goals, ${result.imported.tasks} tasks, ${result.imported.journalEntries} journal entries.`,
      );
      router.refresh();
    } catch {
      toast.error('Could not parse or import JSON file');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      const res = await fetch('/api/settings', { method: 'DELETE' });
      if (!res.ok) {
        toast.error('Could not delete account');
        return;
      }
      toast.success('Account deleted');
      router.push('/login');
      router.refresh();
    } catch {
      toast.error('Network error while deleting account');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your timezone, daily boundaries, grace period, and preferences.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile & Time Boundaries</CardTitle>
            <CardDescription>
              All timestamps are stored in UTC and evaluated in your configured timezone.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="text-sm font-medium">
                Display name
              </label>
              <Input
                id="settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-timezone" className="text-sm font-medium">
                Time zone
              </label>
              <Select
                id="settings-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                {timezones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-week-start" className="text-sm font-medium">
                Week starts on
              </label>
              <Select
                id="settings-week-start"
                value={weekStartsOn}
                onChange={(e) => setWeekStartsOn(e.target.value as WeekStart)}
              >
                {WEEK_STARTS.map((ws) => (
                  <option key={ws} value={ws}>
                    {ws === 'monday' ? 'Monday' : 'Sunday'}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-day-starts" className="text-sm font-medium">
                Day starts at
              </label>
              <Input
                id="settings-day-starts"
                type="time"
                value={dayStartsAt}
                onChange={(e) => setDayStartsAt(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-eod-time" className="text-sm font-medium">
                End-of-day summary time
              </label>
              <Input
                id="settings-eod-time"
                type="time"
                value={eodSummaryTime}
                onChange={(e) => setEodSummaryTime(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-grace" className="text-sm font-medium">
                Grace period for past days (hours)
              </label>
              <Input
                id="settings-grace"
                type="number"
                min={0}
                max={168}
                value={gracePeriodHours}
                onChange={(e) => setGracePeriodHours(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-workload" className="text-sm font-medium">
                Daily realistic workload limit (hours)
              </label>
              <Input
                id="settings-workload"
                type="number"
                step="0.5"
                min={1}
                max={16}
                value={workloadLimitHours}
                onChange={(e) => setWorkloadLimitHours(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-theme" className="text-sm font-medium">
                Theme
              </label>
              <Select
                id="settings-theme"
                value={themePref}
                onChange={(e) => setThemePref(e.target.value as ThemePreference)}
              >
                {THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification Preferences</CardTitle>
            <CardDescription>
              Used when reminders and scheduled end-of-day summaries are dispatched.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={eodEmailSummary}
                onChange={(e) => setEodEmailSummary(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Send End-of-Day summary by email</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={eodPushSummary}
                onChange={(e) => setEodPushSummary(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Send End-of-Day summary push notification</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={emailReminders}
                onChange={(e) => setEmailReminders(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Allow email task reminders</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={pushReminders}
                onChange={(e) => setPushReminders(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Allow Web Push notifications</span>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Focus Timer & Gentle Gamification</CardTitle>
            <CardDescription>
              Customize Pomodoro defaults and toggle streaks, weekly score, and milestone badges.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="settings-pomo-work" className="text-sm font-medium">
                  Focus session length (minutes)
                </label>
                <Input
                  id="settings-pomo-work"
                  type="number"
                  min={5}
                  max={120}
                  value={pomodoroWork}
                  onChange={(e) => setPomodoroWork(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="settings-pomo-break" className="text-sm font-medium">
                  Break length (minutes)
                </label>
                <Input
                  id="settings-pomo-break"
                  type="number"
                  min={1}
                  max={60}
                  value={pomodoroBreak}
                  onChange={(e) => setPomodoroBreak(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={gamificationEnabled}
                onChange={(e) => setGamificationEnabled(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Show gentle gamification (streaks, weekly score, and subtle badges)</span>
            </label>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Data Export & Backup</CardTitle>
          <CardDescription>
            Export your complete data as JSON, task logs as CSV, Year-End Report as PDF, or restore
            from a Go Tracky JSON backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <a href="/api/export/json">
            <Button variant="outline">
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export JSON</span>
            </Button>
          </a>
          <a href="/api/export/csv">
            <Button variant="outline">
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export CSV</span>
            </Button>
          </a>
          <Link href="/reviews/year-end">
            <Button variant="outline">
              <Award className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Year-End PDF Report</span>
            </Button>
          </Link>
          <label className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent cursor-pointer h-10">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{importing ? 'Importing...' : 'Import JSON Backup'}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              disabled={importing}
              className="sr-only"
            />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Testing & Danger Zone</CardTitle>
          <CardDescription>
            Optionally populate sample goals and tasks for testing, or permanently delete your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <Button variant="outline" onClick={handleLoadDemo} disabled={loadingDemo}>
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>{loadingDemo ? 'Loading demo data...' : 'Load demo data'}</span>
          </Button>

          <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete account</span>
          </Button>
        </CardContent>
      </Card>

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Delete your Go Tracky account?"
        description="This permanently deletes your life vision, goals, tasks, logs, and reviews. This action cannot be undone."
      >
        <div className="flex justify-end gap-3 mt-4">
          <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDeleteAccount} disabled={deleting}>
            {deleting ? 'Deleting...' : 'Permanently Delete'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
