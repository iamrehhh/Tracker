'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, Play, Square, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';

const STORAGE_KEY = 'aim_active_focus_v1';

interface StoredFocusState {
  sessionId: string;
  taskId: string | null;
  taskTitle: string | null;
  startedAtMs: number;
  plannedMinutes: number;
}

export function triggerStartFocus(detail: {
  taskId?: string | null;
  taskTitle?: string | null;
  plannedMinutes?: number;
}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aim:start-focus', { detail }));
  }
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch {
    // Ignore audio errors if autoplay blocked
  }
}

export function FocusTimerWidget({
  defaultWorkMinutes = 25,
  defaultBreakMinutes = 5,
}: {
  defaultWorkMinutes?: number;
  defaultBreakMinutes?: number;
}) {
  const router = useRouter();
  const [active, setActive] = useState<StoredFocusState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [workMinutes, setWorkMinutes] = useState(defaultWorkMinutes);
  const [expanded, setExpanded] = useState(false);
  const completedRef = useRef<string | null>(null);

  const completeSession = useCallback(
    async (session: StoredFocusState, action: 'complete' | 'cancel') => {
      if (completedRef.current === session.sessionId) return;
      completedRef.current = session.sessionId;
      localStorage.removeItem(STORAGE_KEY);
      setActive(null);
      setRemainingSeconds(0);

      const elapsedMins = Math.max(
        1,
        Math.round((Date.now() - session.startedAtMs) / 60_000),
      );

      await fetch('/api/focus', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          action,
          actualMinutes: action === 'complete' ? Math.min(session.plannedMinutes, elapsedMins) : 0,
        }),
      });

      if (action === 'complete') {
        playChime();
        toast.success(
          `Focus session complete! Logged ${Math.min(session.plannedMinutes, elapsedMins)}m${
            session.taskTitle ? ` to "${session.taskTitle}"` : ''
          }.`,
        );
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('Go Tracky Focus Timer Complete', {
            body: session.taskTitle
              ? `Great work on "${session.taskTitle}"! Take a ${defaultBreakMinutes}m break.`
              : `Session finished! Take a ${defaultBreakMinutes}m break.`,
          });
        }
      } else {
        toast.info('Focus session cancelled');
      }
      router.refresh();
    },
    [defaultBreakMinutes, router],
  );

  const startFocus = useCallback(
    async (opts?: { taskId?: string | null; taskTitle?: string | null; plannedMinutes?: number }) => {
      const mins = opts?.plannedMinutes ?? workMinutes;
      const res = await fetch('/api/focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: opts?.taskId ?? null,
          plannedMinutes: mins,
        }),
      });
      if (!res.ok) {
        toast.error('Could not start focus timer');
        return;
      }
      const json = await res.json();
      const next: StoredFocusState = {
        sessionId: json.session.id,
        taskId: opts?.taskId ?? null,
        taskTitle: opts?.taskTitle ?? null,
        startedAtMs: new Date(json.session.startedAt).getTime(),
        plannedMinutes: mins,
      };
      completedRef.current = null;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setActive(next);
      setRemainingSeconds(mins * 60);
      setExpanded(false);
      toast.success(`Focus timer started (${mins}m)`);
    },
    [workMinutes],
  );

  // Restore active session from localStorage on mount (avoids network call on every route load)
  useEffect(() => {
    void Promise.resolve().then(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredFocusState;
          setActive(parsed);
        }
      } catch {
        // ignore storage parse error
      }
    });

    const onStartEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        taskId?: string | null;
        taskTitle?: string | null;
        plannedMinutes?: number;
      };
      void startFocus(detail);
    };
    window.addEventListener('aim:start-focus', onStartEvent);
    return () => {
      window.removeEventListener('aim:start-focus', onStartEvent);
    };
  }, [startFocus]);

  // Countdown interval derived from wall-clock startedAtMs so refresh/background stays accurate
  useEffect(() => {
    if (!active) return;

    const tick = () => {
      const endMs = active.startedAtMs + active.plannedMinutes * 60_000;
      const secsLeft = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setRemainingSeconds(secsLeft);
      if (secsLeft <= 0) {
        void completeSession(active, 'complete');
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [active, completeSession]);

  const minsDisplay = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secsDisplay = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <div className="relative">
      {active ? (
        <div className="flex items-center gap-2 rounded-xl border border-primary/40 bg-accent/60 px-2.5 py-1.5 text-xs">
          <Timer className="h-3.5 w-3.5 text-primary animate-pulse shrink-0" aria-hidden="true" />
          <span className="font-mono font-semibold tabular-nums">
            {minsDisplay}:{secsDisplay}
          </span>
          {active.taskTitle && (
            <span className="hidden lg:inline truncate max-w-24 text-muted-foreground">
              {active.taskTitle}
            </span>
          )}
          <button
            type="button"
            onClick={() => void completeSession(active, 'complete')}
            title="Finish & log time"
            aria-label="Finish focus session"
            className="rounded p-1 hover:bg-background text-emerald-600 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void completeSession(active, 'cancel')}
            title="Cancel focus session"
            aria-label="Cancel focus session"
            className="rounded p-1 hover:bg-background text-muted-foreground cursor-pointer"
          >
            <Square className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label="Open focus timer"
            title="Start Focus Timer (Pomodoro)"
            className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
            <span className="hidden xl:inline">Focus</span>
          </button>
          {expanded && (
            <div className="absolute left-0 top-11 z-50 w-56 rounded-2xl border border-border bg-card p-3 shadow-lg space-y-2.5">
              <p className="text-xs font-semibold">Pomodoro Focus Timer</p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={workMinutes}
                  onChange={(e) => setWorkMinutes(Number(e.target.value) || 25)}
                  className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-xs"
                  aria-label="Focus minutes"
                />
                <span className="text-xs text-muted-foreground">min</span>
                <Button size="sm" onClick={() => void startFocus()}>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Start</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
