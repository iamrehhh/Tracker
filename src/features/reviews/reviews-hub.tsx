'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AlertCircle, Award, CalendarRange, Save, Smile, TrendingDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { DailyReviewWorkspace } from '@/features/reviews/daily-review-workspace';
import type {
  DailyReviewPayload,
  MissReasonSummaryPayload,
  PeriodReviewPayload,
} from '@/lib/services/review-service';
import { formatDurationMinutes } from '@/lib/utils';
import { MISS_REASON_LABELS, type MissReasonTag } from '@/types/domain';

type ReviewTab = 'daily' | 'weekly' | 'monthly' | 'reasons';

interface ReviewsHubProps {
  initialTab: ReviewTab;
  dateStr: string;
  initialDaily: DailyReviewPayload | null;
  initialWeekly: PeriodReviewPayload | null;
  initialMonthly: PeriodReviewPayload | null;
  initialReasons: MissReasonSummaryPayload | null;
}

export function ReviewsHub({
  initialTab,
  dateStr,
  initialDaily,
  initialWeekly,
  initialMonthly,
  initialReasons,
}: ReviewsHubProps) {
  const [tab, setTab] = useState<ReviewTab>(initialTab);
  const [loadingTab, setLoadingTab] = useState(false);

  const [daily, setDaily] = useState<DailyReviewPayload | null>(initialDaily);
  const [weekly, setWeekly] = useState<PeriodReviewPayload | null>(initialWeekly);
  const [monthly, setMonthly] = useState<PeriodReviewPayload | null>(initialMonthly);
  const [reasons, setReasons] = useState<MissReasonSummaryPayload | null>(initialReasons);
  const [reasonDays, setReasonDays] = useState('30');

  const [wWorked, setWWorked] = useState(initialWeekly?.reflectionAnswers.whatWorked ?? '');
  const [wDidnt, setWDidnt] = useState(initialWeekly?.reflectionAnswers.whatDidnt ?? '');
  const [wChange, setWChange] = useState(initialWeekly?.reflectionAnswers.whatToChange ?? '');
  const [savingWeekly, setSavingWeekly] = useState(false);

  const [mWorked, setMWorked] = useState(initialMonthly?.reflectionAnswers.whatWorked ?? '');
  const [mDidnt, setMDidnt] = useState(initialMonthly?.reflectionAnswers.whatDidnt ?? '');
  const [mChange, setMChange] = useState(initialMonthly?.reflectionAnswers.whatToChange ?? '');
  const [savingMonthly, setSavingMonthly] = useState(false);

  async function loadPeriod(type: 'weekly' | 'monthly', targetDate: string) {
    setLoadingTab(true);
    try {
      const res = await fetch(`/api/reviews/periodic?view=${type}&date=${targetDate}`);
      if (!res.ok) return;
      const next: PeriodReviewPayload = await res.json();
      if (type === 'weekly') {
        setWeekly(next);
        setWWorked(next.reflectionAnswers.whatWorked);
        setWDidnt(next.reflectionAnswers.whatDidnt);
        setWChange(next.reflectionAnswers.whatToChange);
      } else {
        setMonthly(next);
        setMWorked(next.reflectionAnswers.whatWorked);
        setMDidnt(next.reflectionAnswers.whatDidnt);
        setMChange(next.reflectionAnswers.whatToChange);
      }
    } finally {
      setLoadingTab(false);
    }
  }

  async function loadReasons(days: string) {
    setReasonDays(days);
    setLoadingTab(true);
    try {
      const res = await fetch(`/api/reviews/periodic?view=reasons&days=${days}`);
      if (res.ok) {
        setReasons(await res.json());
      }
    } finally {
      setLoadingTab(false);
    }
  }

  async function switchTab(nextTab: ReviewTab) {
    setTab(nextTab);
    if (nextTab === 'daily' && !daily) {
      setLoadingTab(true);
      try {
        const res = await fetch(`/api/reviews/daily?date=${dateStr}`);
        if (res.ok) setDaily(await res.json());
      } finally {
        setLoadingTab(false);
      }
    } else if (nextTab === 'weekly' && !weekly) {
      await loadPeriod('weekly', dateStr);
    } else if (nextTab === 'monthly' && !monthly) {
      await loadPeriod('monthly', dateStr);
    } else if (nextTab === 'reasons' && !reasons) {
      await loadReasons(reasonDays);
    }
  }

  async function savePeriodicReflection(
    type: 'weekly' | 'monthly',
    periodStart: string,
    whatWorked: string,
    whatDidnt: string,
    whatToChange: string,
  ) {
    if (type === 'weekly') setSavingWeekly(true);
    else setSavingMonthly(true);
    try {
      const res = await fetch('/api/reviews/periodic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          periodStart,
          whatWorked,
          whatDidnt,
          whatToChange,
        }),
      });
      if (!res.ok) {
        toast.error('Could not save reflection');
        return;
      }
      toast.success(`${type === 'weekly' ? 'Weekly' : 'Monthly'} reflection saved`);
    } finally {
      setSavingWeekly(false);
      setSavingMonthly(false);
    }
  }

  function renderPeriodView(
    data: PeriodReviewPayload,
    worked: string,
    setWorked: (v: string) => void,
    didnt: string,
    setDidnt: (v: string) => void,
    change: string,
    setChange: (v: string) => void,
    saving: boolean,
  ) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold capitalize">
              {data.type} Review ({data.periodStart} → {data.periodEnd})
            </h2>
            <p className="text-sm text-muted-foreground">
              Derived directly from your task logs, goal contributions, habits, and diary mood.
            </p>
          </div>
          <Input
            type="date"
            aria-label={`Select date in ${data.type} period`}
            value={data.periodStart}
            onChange={(e) => void loadPeriod(data.type, e.target.value)}
            className="w-40"
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Completion rate</p>
            <p className="text-2xl font-semibold tabular-nums text-primary mt-1">
              {data.stats.completionPercent}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {data.stats.doneCount} done · {data.stats.partialCount} partial ·{' '}
              {data.stats.missedCount} missed
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Time logged</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {formatDurationMinutes(data.stats.totalActualMinutes)}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Smile className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Mood average</span>
            </p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {data.moodAverage !== null ? `${data.moodAverage}/5` : '—'}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Habit consistency</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {data.habitConsistencyPercent !== null ? `${data.habitConsistencyPercent}%` : '—'}
            </p>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Best & Worst Days</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between rounded-xl border border-border p-3">
                <span className="text-muted-foreground">Best day</span>
                <span className="font-semibold">
                  {data.bestDay ? `${data.bestDay.date} (${data.bestDay.completionPercent}%)` : '—'}
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-border p-3">
                <span className="text-muted-foreground">Worst day</span>
                <span className="font-semibold">
                  {data.worstDay
                    ? `${data.worstDay.date} (${data.worstDay.completionPercent}%)`
                    : '—'}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-amber-500" aria-hidden="true" />
                <span>Top Missed Reasons</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.topMissedReasons.length === 0 ? (
                <p className="text-xs text-muted-foreground">No miss reasons logged in this period.</p>
              ) : (
                <div className="space-y-2">
                  {data.topMissedReasons.map((r) => (
                    <div key={r.tag} className="flex items-center justify-between text-xs">
                      <span>{MISS_REASON_LABELS[r.tag]}</span>
                      <span className="font-semibold tabular-nums">
                        {r.count} ({r.percent}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Goal Progress in This Period</CardTitle>
          </CardHeader>
          <CardContent>
            {data.goalChanges.length === 0 ? (
              <p className="text-xs text-muted-foreground">No goal-linked completions recorded.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.goalChanges.map((g) => (
                  <div
                    key={g.goalId}
                    className="flex items-center justify-between rounded-xl border border-border p-3 text-sm"
                  >
                    <span className="font-medium truncate">{g.goalTitle}</span>
                    <Badge variant="success">
                      +{g.contribution} {g.unit ?? 'units'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reflection</CardTitle>
            <CardDescription>What worked? What didn&apos;t? What will I change?</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void savePeriodicReflection(
                  data.type,
                  data.periodStart,
                  worked,
                  didnt,
                  change,
                );
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="text-sm font-medium">What worked?</label>
                <Textarea rows={2} value={worked} onChange={(e) => setWorked(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">What didn&apos;t?</label>
                <Textarea rows={2} value={didnt} onChange={(e) => setDidnt(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">What will I change?</label>
                <Textarea rows={2} value={change} onChange={(e) => setChange(e.target.value)} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save Reflection'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="inline-flex rounded-xl border border-border bg-card p-1">
          {(
            [
              { key: 'daily', label: 'Daily EOD' },
              { key: 'weekly', label: 'Weekly' },
              { key: 'monthly', label: 'Monthly' },
              { key: 'reasons', label: 'Miss Reasons' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => void switchTab(item.key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                tab === item.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Link href="/reviews/year-end" prefetch={false}>
          <Button variant="outline" size="sm">
            <Award className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Year-End Report & PDF</span>
          </Button>
        </Link>
      </div>

      {loadingTab && (
        <div className="space-y-3 animate-pulse">
          <div className="h-8 w-52 rounded-lg bg-muted" />
          <div className="h-28 rounded-2xl bg-muted" />
        </div>
      )}

      {!loadingTab && tab === 'daily' && daily && (
        <DailyReviewWorkspace key={daily.date} initialReview={daily} />
      )}

      {!loadingTab &&
        tab === 'weekly' &&
        weekly &&
        renderPeriodView(
          weekly,
          wWorked,
          setWWorked,
          wDidnt,
          setWDidnt,
          wChange,
          setWChange,
          savingWeekly,
        )}

      {!loadingTab &&
        tab === 'monthly' &&
        monthly &&
        renderPeriodView(
          monthly,
          mWorked,
          setMWorked,
          mDidnt,
          setMDidnt,
          mChange,
          setMChange,
          savingMonthly,
        )}

      {!loadingTab && tab === 'reasons' && reasons && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-amber-500" aria-hidden="true" />
                <span>Miss-Reason Tracking</span>
              </h2>
              <p className="text-sm text-muted-foreground">
                Spot recurring friction points across missed and partial tasks ({reasons.startDate} →{' '}
                {reasons.endDate}).
              </p>
            </div>
            <Select
              aria-label="Reason range"
              value={reasonDays}
              onChange={(e) => void loadReasons(e.target.value)}
              className="w-40"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="365">Last 365 days</option>
            </Select>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Breakdown ({reasons.totalMissedOrPartial} missed/partial tasks)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {reasons.byReason.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No missed or partial tasks in this range.
                </p>
              ) : (
                reasons.byReason.map((row) => (
                  <div key={row.tag} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium">
                      <span>
                        {row.tag === 'untagged'
                          ? 'Untagged'
                          : MISS_REASON_LABELS[row.tag as MissReasonTag]}
                      </span>
                      <span className="tabular-nums">
                        {row.count} ({row.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500"
                        style={{ width: `${row.percent}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>Recent Logged Explanations</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {reasons.recentEntries.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nothing logged yet.</p>
              ) : (
                reasons.recentEntries.map((entry, idx) => (
                  <div
                    key={`${entry.taskId}:${entry.date}:${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-sm">{entry.title}</p>
                      <p className="text-muted-foreground">
                        {entry.date} · {entry.status}
                        {entry.note ? ` · "${entry.note}"` : ''}
                      </p>
                    </div>
                    <Badge variant={entry.tag ? 'warning' : 'outline'}>
                      {entry.tag ? MISS_REASON_LABELS[entry.tag] : 'Untagged'}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
