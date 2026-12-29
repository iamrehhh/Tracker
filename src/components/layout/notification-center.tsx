'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Bell, BellRing, Check, Clock, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

interface ReminderItem {
  id: string;
  title: string;
  remindAt: string;
  recurrenceRule: string | null;
  channel: 'push' | 'email' | 'both';
  status: string;
  linkedTaskId: string | null;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationCenter({ todayDate }: { todayDate: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'notifications' | 'reminders'>('notifications');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);

  // Quick Reminder Form
  const [rTitle, setRTitle] = useState('');
  const [rDate, setRDate] = useState(todayDate);
  const [rTime, setRTime] = useState('18:00');
  const [rRecurrence, setRRecurrence] = useState<'once' | 'daily' | 'weekly' | 'monthly'>('once');
  const [rChannel, setRChannel] = useState<'both' | 'push' | 'email'>('both');
  const [creatingReminder, setCreatingReminder] = useState(false);

  const loadNotifications = useCallback(async () => {
    const res = await fetch('/api/notifications');
    if (res.ok) {
      const json = await res.json();
      setNotifications(json.notifications ?? []);
      setReminders(json.reminders ?? []);
      setUnreadCount(json.unreadCount ?? 0);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
        setPushSupported(true);
        setPushEnabled(Notification.permission === 'granted');
      }
    });
  }, []);

  async function handleEnablePush() {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      toast.error('Web Push VAPID public key is not configured in environment variables.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        toast.error('Notification permission was not granted.');
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });

      const jsonSub = sub.toJSON();
      const res = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint,
          keys: jsonSub.keys,
        }),
      });
      if (!res.ok) {
        toast.error('Could not save push subscription');
        return;
      }
      setPushEnabled(true);
      toast.success('Web Push notifications enabled');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to enable Web Push');
    }
  }

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    await loadNotifications();
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!rTitle.trim()) return;
    setCreatingReminder(true);
    try {
      const recurrenceRule =
        rRecurrence === 'once'
          ? null
          : rRecurrence === 'daily'
            ? 'FREQ=DAILY'
            : rRecurrence === 'weekly'
              ? 'FREQ=WEEKLY'
              : 'FREQ=MONTHLY';

      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: rTitle.trim(),
          date: rDate,
          time: rTime,
          recurrenceRule,
          channel: rChannel,
        }),
      });
      if (!res.ok) {
        toast.error('Could not create reminder');
        return;
      }
      setRTitle('');
      toast.success('Reminder scheduled');
      await loadNotifications();
      router.refresh();
    } finally {
      setCreatingReminder(false);
    }
  }

  async function handleReminderAction(
    id: string,
    action: 'snooze' | 'mark_done' | 'dismiss',
  ) {
    const res = await fetch(`/api/reminders/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, snoozeMinutes: 15 }),
    });
    if (!res.ok) {
      toast.error('Could not update reminder');
      return;
    }
    toast.success(
      action === 'snooze'
        ? 'Snoozed for 15 minutes'
        : action === 'mark_done'
          ? 'Marked done'
          : 'Dismissed',
    );
    await loadNotifications();
    router.refresh();
  }

  async function deleteReminder(id: string) {
    await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
    await loadNotifications();
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void loadNotifications();
        }}
        aria-label="Open notifications and reminders"
        className="relative inline-flex items-center justify-center rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {unreadCount}
          </span>
        )}
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Notifications & Reminders"
        className="max-w-xl"
      >
        <div className="space-y-4">
          {/* Web Push Opt-In Bar */}
          {pushSupported && !pushEnabled && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/50 p-3 text-xs">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Enable Web Push to receive reminders & End-of-Day summaries.</span>
              </div>
              <Button size="sm" onClick={handleEnablePush}>
                Enable Push
              </Button>
            </div>
          )}

          {/* Tabs */}
          <div className="flex items-center justify-between">
            <div className="inline-flex rounded-xl border border-border p-1">
              <button
                type="button"
                onClick={() => setTab('notifications')}
                className={`px-3 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                  tab === 'notifications'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground'
                }`}
              >
                Inbox ({unreadCount})
              </button>
              <button
                type="button"
                onClick={() => setTab('reminders')}
                className={`px-3 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                  tab === 'reminders'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground'
                }`}
              >
                Reminders ({reminders.length})
              </button>
            </div>

            {tab === 'notifications' && unreadCount > 0 && (
              <Button size="sm" variant="ghost" onClick={markAllRead}>
                Mark all read
              </Button>
            )}
          </div>

          {tab === 'notifications' ? (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No notifications yet.
                </p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 text-sm space-y-1 ${
                      n.readAt ? 'border-border bg-background' : 'border-primary/40 bg-accent/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{n.title}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleCreateReminder} className="space-y-2.5 rounded-xl bg-muted/40 p-3">
                <Input
                  value={rTitle}
                  onChange={(e) => setRTitle(e.target.value)}
                  placeholder="Reminder title..."
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Input
                    type="date"
                    aria-label="Reminder date"
                    value={rDate}
                    onChange={(e) => setRDate(e.target.value)}
                  />
                  <Input
                    type="time"
                    aria-label="Reminder time"
                    value={rTime}
                    onChange={(e) => setRTime(e.target.value)}
                  />
                  <Select
                    aria-label="Reminder recurrence"
                    value={rRecurrence}
                    onChange={(e) =>
                      setRRecurrence(e.target.value as 'once' | 'daily' | 'weekly' | 'monthly')
                    }
                  >
                    <option value="once">Once</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </Select>
                  <Select
                    aria-label="Reminder channel"
                    value={rChannel}
                    onChange={(e) => setRChannel(e.target.value as 'both' | 'push' | 'email')}
                  >
                    <option value="both">Push & Email</option>
                    <option value="push">Push only</option>
                    <option value="email">Email only</option>
                  </Select>
                </div>
                <Button size="sm" type="submit" disabled={creatingReminder}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Reminder</span>
                </Button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {reminders.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No reminders created yet.
                  </p>
                ) : (
                  reminders.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-sm">{r.title}</p>
                        <p className="text-muted-foreground">
                          {new Date(r.remindAt).toLocaleString()} · {r.channel} ·{' '}
                          <Badge variant="outline">{r.status}</Badge>
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {r.status !== 'completed' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleReminderAction(r.id, 'snooze')}
                              title="Snooze 15m"
                            >
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>15m</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleReminderAction(r.id, 'mark_done')}
                              title="Mark done"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete reminder"
                          onClick={() => void deleteReminder(r.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
