'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Download,
  Flame,
  Save,
  Sparkles,
  Target,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, Textarea } from '@/components/ui/input';
import type { YearEndGoalOutcome, YearEndReportData } from '@/lib/services/year-end-service';

const OUTCOME_BADGE: Record<
  YearEndGoalOutcome,
  'success' | 'warning' | 'danger' | 'secondary'
> = {
  Achieved: 'success',
  Partial: 'warning',
  'Not achieved': 'danger',
  Dropped: 'secondary',
};

export function YearEndWorkspace({
  initialReport,
  currentYear,
}: {
  initialReport: YearEndReportData;
  currentYear: number;
}) {
  const router = useRouter();
  const [report, setReport] = useState(initialReport);
  const [selectedCarryIds, setSelectedCarryIds] = useState<string[]>(() =>
    initialReport.goals
      .filter((g) => g.outcome !== 'Achieved' && g.outcome !== 'Dropped' && !g.alreadyCarriedForward)
      .map((g) => g.id),
  );
  const [carrying, setCarrying] = useState(false);

  const [biggestWins, setBiggestWins] = useState(initialReport.annualReflection.biggestWins);
  const [hardestLessons, setHardestLessons] = useState(
    initialReport.annualReflection.hardestLessons,
  );
  const [nextYearTheme, setNextYearTheme] = useState(initialReport.annualReflection.nextYearTheme);
  const [savingReflection, setSavingReflection] = useState(false);

  const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear - i);

  async function handleYearChange(nextYear: string) {
    const res = await fetch(`/api/reviews/year-end?year=${nextYear}`);
    if (res.ok) {
      const next: YearEndReportData = await res.json();
      setReport(next);
      setBiggestWins(next.annualReflection.biggestWins);
      setHardestLessons(next.annualReflection.hardestLessons);
      setNextYearTheme(next.annualReflection.nextYearTheme);
      setSelectedCarryIds(
        next.goals
          .filter(
            (g) => g.outcome !== 'Achieved' && g.outcome !== 'Dropped' && !g.alreadyCarriedForward,
          )
          .map((g) => g.id),
      );
    }
  }

  async function handleSaveReflection(e: React.FormEvent) {
    e.preventDefault();
    setSavingReflection(true);
    try {
      const res = await fetch('/api/reviews/year-end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: report.year,
          biggestWins,
          hardestLessons,
          nextYearTheme,
        }),
      });
      if (!res.ok) {
        toast.error('Failed to save annual reflection');
        return;
      }
      toast.success('Annual reflection saved');
      router.refresh();
    } finally {
      setSavingReflection(false);
    }
  }

  async function handleCarryForward() {
    if (selectedCarryIds.length === 0) {
      toast.error('Select at least one unfinished goal to carry forward.');
      return;
    }
    setCarrying(true);
    try {
      const res = await fetch('/api/goals/carry-forward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromYear: report.year,
          goalIds: selectedCarryIds,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Could not carry goals forward');
        return;
      }
      toast.success(`Carried ${json.createdCount} goal(s) forward to ${json.targetYear}`);
      await handleYearChange(String(report.year));
      router.refresh();
    } finally {
      setCarrying(false);
    }
  }

  const eligibleCarryGoals = report.goals.filter(
    (g) => g.outcome !== 'Achieved' && g.outcome !== 'Dropped' && !g.alreadyCarriedForward,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/reviews"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Reviews</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Award className="h-6 w-6 text-primary" aria-hidden="true" />
              <span>{report.year} Year-End Report</span>
            </h1>
            <Badge variant={report.isYearSoFar ? 'default' : 'success'}>
              {report.isYearSoFar ? 'Year So Far' : 'Finalized'}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Report year"
            value={String(report.year)}
            onChange={(e) => void handleYearChange(e.target.value)}
            className="w-28"
          >
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </Select>

          <a href={`/api/export/year-end-pdf?year=${report.year}`}>
            <Button>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export PDF</span>
            </Button>
          </a>
        </div>
      </div>

      {/* Headline Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Tasks Done</p>
          <p className="text-xl font-semibold tabular-nums mt-1">
            {report.summary.totalTasksCompleted}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Completion</p>
          <p className="text-xl font-semibold tabular-nums text-primary mt-1">
            {report.summary.completionRate}%
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Focus Hours</p>
          <p className="text-xl font-semibold tabular-nums mt-1">
            {report.summary.totalFocusHours}h
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Longest Streak</span>
          </p>
          <p className="text-xl font-semibold tabular-nums mt-1">
            {report.summary.longestExecutionStreak}d
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Best Month</p>
          <p className="text-sm font-semibold mt-1.5">
            {report.summary.bestMonth
              ? `${report.summary.bestMonth.month} (${report.summary.bestMonth.completionPercent}%)`
              : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Peak Rhythm</p>
          <p className="text-sm font-semibold mt-1.5">
            {report.summary.mostProductiveWeekday?.weekday ?? '—'} ·{' '}
            {report.summary.mostProductiveTimeOfDay?.bucket.split(' ')[0] ?? '—'}
          </p>
        </Card>
      </div>

      {/* Yearly Goals Outcomes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Yearly Goals & Exact Numbers</span>
          </CardTitle>
          <CardDescription>
            Longest habit streak: {report.summary.longestHabitStreakLabel}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {report.goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No goals recorded for {report.year}.</p>
          ) : (
            report.goals.map((g) => (
              <div
                key={g.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-border p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-sm">{g.title}</span>
                    <Badge variant="outline">{g.categoryLabel}</Badge>
                    <Badge variant={OUTCOME_BADGE[g.outcome]}>{g.outcome}</Badge>
                    {g.alreadyCarriedForward && (
                      <Badge variant="secondary">Carried to {report.year + 1}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {g.actualValue} / {g.targetValue} {g.unit ?? ''} ({g.progressPercent}%) ·{' '}
                    {g.ruleSummary}
                  </p>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Carry Forward Unfinished Goals */}
      {eligibleCarryGoals.length > 0 && (
        <Card className="border-primary/30 bg-accent/20">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Carry Forward to {report.year + 1}</span>
            </CardTitle>
            <CardDescription>
              Select unfinished goals to roll into {report.year + 1} as fresh active goals linked to
              their origin.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {eligibleCarryGoals.map((g) => (
              <label key={g.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedCarryIds.includes(g.id)}
                  onChange={(e) =>
                    setSelectedCarryIds((prev) =>
                      e.target.checked ? [...prev, g.id] : prev.filter((id) => id !== g.id),
                    )
                  }
                  className="h-4 w-4 accent-primary"
                />
                <span>
                  {g.title} ({g.progressPercent}%)
                </span>
              </label>
            ))}
            <Button onClick={handleCarryForward} disabled={carrying}>
              <span>Carry selected to {report.year + 1}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Breakdown Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {report.categoryBreakdown.length === 0 ? (
              <p className="text-muted-foreground">No task data.</p>
            ) : (
              report.categoryBreakdown.map((c) => (
                <div key={c.category} className="flex justify-between">
                  <span>
                    {c.category} ({c.totalTasks})
                  </span>
                  <span className="font-semibold tabular-nums">{c.completionPercent}%</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Common Miss Reasons</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {report.missReasons.length === 0 ? (
              <p className="text-muted-foreground">No misses logged.</p>
            ) : (
              report.missReasons.map((m) => (
                <div key={m.reason} className="flex justify-between">
                  <span>{m.reason}</span>
                  <span className="font-semibold tabular-nums">{m.count}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Mood Trend</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {report.moodTrend.length === 0 ? (
              <p className="text-muted-foreground">No mood ratings logged.</p>
            ) : (
              report.moodTrend.map((m) => (
                <div key={m.month} className="flex justify-between">
                  <span>{m.month}</span>
                  <span className="font-semibold tabular-nums">{m.averageMood} / 5</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Highlights & Annual Reflection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Highlights from Your Reflections</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-80 overflow-y-auto">
            {report.reflectionHighlights.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Save daily, weekly, or monthly reflections to see your highlights compiled here.
              </p>
            ) : (
              report.reflectionHighlights.map((h, i) => (
                <div key={i} className="rounded-xl border border-border p-3 text-xs space-y-1">
                  <div className="flex justify-between text-muted-foreground">
                    <span>{h.date}</span>
                    <span className="capitalize">{h.type}</span>
                  </div>
                  <p>{h.snippet}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Annual Closing Reflection</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveReflection} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Biggest wins of {report.year}</label>
                <Textarea
                  rows={2}
                  value={biggestWins}
                  onChange={(e) => setBiggestWins(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Hardest lessons learned</label>
                <Textarea
                  rows={2}
                  value={hardestLessons}
                  onChange={(e) => setHardestLessons(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Theme for {report.year + 1}</label>
                <Textarea
                  rows={2}
                  value={nextYearTheme}
                  onChange={(e) => setNextYearTheme(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={savingReflection}>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savingReflection ? 'Saving...' : 'Save Annual Reflection'}</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
