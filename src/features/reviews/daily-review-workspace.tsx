'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Save,
  Target,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { addDaysToDateString } from '@/lib/engine/timezone';
import type { DailyReviewPayload } from '@/lib/services/review-service';
import { formatDurationMinutes } from '@/lib/utils';
import { MISS_REASON_LABELS, MISS_REASON_TAGS, type MissReasonTag } from '@/types/domain';

export function DailyReviewWorkspace({ initialReview }: { initialReview: DailyReviewPayload }) {
  const router = useRouter();
  const [review, setReview] = useState(initialReview);
  const [whatWentWell, setWhatWentWell] = useState(initialReview.reflectionAnswers.whatWentWell);
  const [whatToImprove, setWhatToImprove] = useState(initialReview.reflectionAnswers.whatToImprove);
  const [savingReflection, setSavingReflection] = useState(false);

  const [reasonDrafts, setReasonDrafts] = useState<
    Record<string, { tag: MissReasonTag; note: string }>
  >(() => {
    const map: Record<string, { tag: MissReasonTag; note: string }> = {};
    for (const item of initialReview.needsReasonTasks) {
      map[item.taskId] = {
        tag: item.missReasonTag ?? 'no_time',
        note: item.missReasonNote ?? '',
      };
    }
    return map;
  });

  const [rescheduleDates, setRescheduleDates] = useState<Record<string, string>>({});

  async function refreshReview() {
    const res = await fetch(`/api/reviews/daily?date=${review.date}`);
    if (res.ok) {
      const next: DailyReviewPayload = await res.json();
      setReview(next);
    }
    router.refresh();
  }

  async function saveMissReason(taskId: string, status: 'missed' | 'partial') {
    const draft = reasonDrafts[taskId] ?? { tag: 'no_time' as MissReasonTag, note: '' };
    const res = await fetch('/api/reviews/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'miss_reason',
        date: review.date,
        taskId,
        status,
        missReasonTag: draft.tag,
        missReasonNote: draft.note.trim() || null,
      }),
    });
    if (!res.ok) {
      toast.error('Could not save reason');
      return;
    }
    toast.success('Reason saved');
    await refreshReview();
  }

  async function handleRollover(
    taskId: string,
    action: 'moved_tomorrow' | 'rescheduled' | 'dropped',
  ) {
    const targetDate = rescheduleDates[taskId] || addDaysToDateString(review.date, 2);
    const res = await fetch('/api/reviews/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'rollover',
        date: review.date,
        taskId,
        action,
        targetDate: action === 'rescheduled' ? targetDate : undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? 'Could not perform rollover');
      return;
    }
    toast.success(
      action === 'dropped'
        ? 'Task dropped for today'
        : `Task scheduled for ${json.destinationDate}`,
    );
    await refreshReview();
  }

  async function handleSaveReflection(e: React.FormEvent) {
    e.preventDefault();
    setSavingReflection(true);
    try {
      const res = await fetch('/api/reviews/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'reflection',
          date: review.date,
          whatWentWell,
          whatToImprove,
        }),
      });
      if (!res.ok) {
        toast.error('Could not save reflection');
        return;
      }
      toast.success('Daily reflection saved');
      await refreshReview();
    } finally {
      setSavingReflection(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>End-of-Day Summary</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Review {review.date}, tag reasons for missed or partial tasks, and choose what rolls over.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="Review date"
            value={review.date}
            onChange={(e) => router.push(`/reviews?date=${e.target.value}`)}
            className="w-40"
          />
        </div>
      </div>

      {/* Auto-computed Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Completion</p>
          <p className="text-2xl font-semibold tabular-nums mt-1 text-primary">
            {review.stats.completionPercent}%
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Done / Partial</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {review.stats.doneCount} / {review.stats.partialCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Skipped / Missed</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {review.stats.skippedCount} / {review.stats.missedCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Focus / Actual</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {formatDurationMinutes(review.stats.totalActualMinutes)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Streak</span>
          </p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {review.streak.currentStreak}d
          </p>
        </Card>
      </div>

      {/* Goal Progress Changes Today */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Goal Progress Changes Today</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {review.goalChangesToday.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No linked goal tasks were completed or partially completed on {review.date}.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {review.goalChangesToday.map((g) => (
                <div
                  key={g.goalId}
                  className="flex items-center justify-between rounded-xl border border-border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{g.goalTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.tasksCompletedToday} task(s) logged
                    </p>
                  </div>
                  <Badge variant="success">
                    +{g.contributionToday} {g.unit ?? 'units'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Miss / Partial Reason Tagging */}
      {review.needsReasonTasks.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Why were these missed or partial?</CardTitle>
            <CardDescription>
              Capturing honest reasons helps surface patterns over the year.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {review.needsReasonTasks.map((task) => {
              const draft = reasonDrafts[task.taskId] ?? { tag: 'no_time' as MissReasonTag, note: '' };
              return (
                <div
                  key={task.taskId}
                  className="rounded-xl border border-border p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{task.title}</span>
                    <Badge variant={task.status === 'missed' ? 'danger' : 'warning'}>
                      {task.status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Select
                      aria-label={`Reason for ${task.title}`}
                      value={draft.tag}
                      onChange={(e) =>
                        setReasonDrafts((prev) => ({
                          ...prev,
                          [task.taskId]: { ...draft, tag: e.target.value as MissReasonTag },
                        }))
                      }
                    >
                      {MISS_REASON_TAGS.map((tag) => (
                        <option key={tag} value={tag}>
                          {MISS_REASON_LABELS[tag]}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={draft.note}
                      onChange={(e) =>
                        setReasonDrafts((prev) => ({
                          ...prev,
                          [task.taskId]: { ...draft, note: e.target.value },
                        }))
                      }
                      placeholder="Optional note..."
                      className="sm:col-span-2"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={review.isLocked}
                      onClick={() =>
                        void saveMissReason(
                          task.taskId,
                          task.status === 'partial' ? 'partial' : 'missed',
                        )
                      }
                    >
                      Save Reason
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Rollover Choices */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Unfinished Tasks — Rollover Choices</CardTitle>
          <CardDescription>
            Nothing is carried over silently. Choose explicitly per task: move to tomorrow, reschedule, or drop.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {review.rolloverCandidates.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>All tasks for {review.date} are resolved.</span>
            </div>
          ) : (
            review.rolloverCandidates.map((item) => (
              <div
                key={item.taskId}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-border p-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{item.title}</span>
                    <Badge variant="outline">{item.status}</Badge>
                    {item.rolloverAction !== 'none' && (
                      <Badge variant="secondary">{item.rolloverAction.replace('_', ' ')}</Badge>
                    )}
                  </div>
                  {item.goalTitle && (
                    <p className="text-xs text-muted-foreground mt-0.5">Goal: {item.goalTitle}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={review.isLocked || item.rolloverAction !== 'none'}
                    onClick={() => void handleRollover(item.taskId, 'moved_tomorrow')}
                  >
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Move to tomorrow</span>
                  </Button>

                  <div className="flex items-center gap-1">
                    <Input
                      type="date"
                      aria-label={`Reschedule date for ${item.title}`}
                      value={rescheduleDates[item.taskId] ?? addDaysToDateString(review.date, 2)}
                      onChange={(e) =>
                        setRescheduleDates((prev) => ({ ...prev, [item.taskId]: e.target.value }))
                      }
                      className="h-8 w-36 text-xs px-2 py-1"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={review.isLocked || item.rolloverAction !== 'none'}
                      onClick={() => void handleRollover(item.taskId, 'rescheduled')}
                    >
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reschedule</span>
                    </Button>
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={review.isLocked || item.rolloverAction !== 'none'}
                    onClick={() => void handleRollover(item.taskId, 'dropped')}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Drop</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Daily Reflection Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daily Reflection</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveReflection} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ref-well" className="text-sm font-medium">
                What went well today?
              </label>
              <Textarea
                id="ref-well"
                rows={3}
                value={whatWentWell}
                onChange={(e) => setWhatWentWell(e.target.value)}
                placeholder="Wins, focus blocks, energy..."
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ref-improve" className="text-sm font-medium">
                What will you improve tomorrow?
              </label>
              <Textarea
                id="ref-improve"
                rows={3}
                value={whatToImprove}
                onChange={(e) => setWhatToImprove(e.target.value)}
                placeholder="One adjustment for tomorrow..."
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingReflection}>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savingReflection ? 'Saving...' : 'Save Reflection'}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Linked Journal Entry */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Linked Journal Entry</span>
            </CardTitle>
            <Link
              href={`/journal?date=${review.date}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              Open in Journal
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {review.linkedJournal ? (
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {review.linkedJournal.mood && (
                  <Badge variant="default">Mood {review.linkedJournal.mood}/5</Badge>
                )}
                {review.linkedJournal.tags.map((t) => (
                  <Badge key={t} variant="secondary">
                    #{t}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-muted-foreground whitespace-pre-line">
                {review.linkedJournal.excerpt || 'Entry recorded for this day.'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No journal entry written for {review.date} yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
