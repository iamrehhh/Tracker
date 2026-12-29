'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, BarChart3, Flame, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import type { AnalyticsRange, getAnalyticsDashboardData } from '@/lib/services/analytics-service';
import { formatDurationMinutes } from '@/lib/utils';
import { GOAL_CATEGORIES, GOAL_CATEGORY_LABELS } from '@/types/domain';

type AnalyticsData = Awaited<ReturnType<typeof getAnalyticsDashboardData>>;

export function AnalyticsWorkspace({ initialData }: { initialData: AnalyticsData }) {
  const [data, setData] = useState(initialData);
  const [range, setRange] = useState<AnalyticsRange>(initialData.range);
  const [category, setCategory] = useState<string>('all');
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  async function applyFilters(nextRange: AnalyticsRange, nextCat: string) {
    setRange(nextRange);
    setCategory(nextCat);
    const params = new URLSearchParams({ range: nextRange });
    if (nextCat !== 'all') params.set('category', nextCat);
    const res = await fetch(`/api/analytics?${params.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  }

  const trendData =
    trendGranularity === 'daily'
      ? data.dailyTrend.map((d) => ({ label: d.date.slice(5), completionPercent: d.completionPercent }))
      : trendGranularity === 'weekly'
        ? data.weeklyTrend.map((w) => ({
            label: w.weekStart.slice(5),
            completionPercent: w.completionPercent,
          }))
        : data.monthlyTrend.map((m) => ({
            label: m.month,
            completionPercent: m.completionPercent,
          }));

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Analytics</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Completion rates, time accuracy, miss patterns, goal pace, and mood correlation (
            {data.startDate} → {data.endDate}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Date range"
            value={range}
            onChange={(e) => void applyFilters(e.target.value as AnalyticsRange, category)}
            className="w-36"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="ytd">Year to date</option>
          </Select>

          <Select
            aria-label="Category filter"
            value={category}
            onChange={(e) => void applyFilters(range, e.target.value)}
            className="w-44"
          >
            <option value="all">All categories</option>
            {GOAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GOAL_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Completion rate</p>
          <p className="text-2xl font-semibold tabular-nums text-primary mt-1">
            {data.overall.completionPercent}%
          </p>
          <p className="text-[11px] text-muted-foreground">
            {data.overall.doneCount}/{data.overall.totalTasks} tasks done
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Planned time</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {formatDurationMinutes(data.overall.totalEstimatedMinutes)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Actual time logged</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {formatDurationMinutes(data.overall.totalActualMinutes)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Missed tasks</p>
          <p className="text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {data.overall.missedCount}
          </p>
        </Card>
      </div>

      {/* Gentle Gamification (subtle & toggleable in settings) */}
      {data.gamification.enabled && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-xs text-muted-foreground">Weekly score</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {data.gamification.weeklyScore} / 100
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-l border-border pl-4">
                <Flame className="h-5 w-5 text-amber-500" aria-hidden="true" />
                <div>
                  <p className="text-xs text-muted-foreground">Execution streak</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {data.gamification.currentStreak}d (best {data.gamification.longestStreak}d)
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data.gamification.earnedBadges.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  Keep showing up to unlock gentle milestones.
                </span>
              ) : (
                data.gamification.earnedBadges.map((b) => (
                  <Badge key={b.type} variant="default" title={b.description}>
                    <Award className="h-3 w-3" aria-hidden="true" />
                    <span>{b.title}</span>
                  </Badge>
                ))
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Completion Trend */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Completion Rate Trend</CardTitle>
              <CardDescription>Daily, weekly, and monthly completion %</CardDescription>
            </div>
            <div className="inline-flex rounded-lg border border-border p-0.5 text-xs">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setTrendGranularity(g)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    trendGranularity === g
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-64">
            {trendData.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">No data in range.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis domain={[0, 100]} fontSize={11} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="completionPercent"
                    name="Completion %"
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 2. Planned vs Actual Time */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Planned vs Actual Minutes</CardTitle>
            <CardDescription>Estimated effort compared to recorded actual time</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.dailyTrend.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">No data in range.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.dailyTrend.map((d) => ({ ...d, label: d.date.slice(5) }))}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="plannedMinutes" name="Planned (m)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="actualMinutes" name="Actual (m)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 3. Best/Worst Weekdays */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Completion by Weekday</CardTitle>
            <CardDescription>Spot your strongest and weakest days of the week</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekdayStats}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="weekday" fontSize={11} />
                <YAxis domain={[0, 100]} fontSize={11} />
                <Tooltip />
                <Bar dataKey="completionPercent" name="Completion %" fill="#14b8a6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 4. Productivity by Time of Day */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Productivity by Time of Day</CardTitle>
            <CardDescription>Completed tasks and completion rate across time blocks</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.timeOfDayStats}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="bucket" fontSize={11} />
                <YAxis domain={[0, 100]} fontSize={11} />
                <Tooltip />
                <Bar dataKey="completionPercent" name="Completion %" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 5. Category Breakdown & Missed Tasks */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category Performance & Misses</CardTitle>
            <CardDescription>Completion rate and missed count per life area</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.categoryBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">No tasks in range.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.categoryBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="category" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="completionPercent" name="Completion %" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="missedCount" name="Missed count" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 6. Miss-Reason Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Miss-Reason Breakdown</CardTitle>
            <CardDescription>Most frequent reasons tasks were missed or partial</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.missReasonBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                No missed/partial tasks in this range.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.missReasonBreakdown} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis type="number" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="reason" width={110} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" name="Count" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 7. Mood vs Productivity Correlation */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Mood vs Productivity Correlation</CardTitle>
            <CardDescription>Daily journal mood (1–5) vs task completion %</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.moodCorrelation.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                Log mood in your Journal alongside tasks to see correlation.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data.moodCorrelation.map((m) => ({ ...m, label: m.date.slice(5) }))}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis yAxisId="left" domain={[0, 100]} fontSize={11} />
                  <YAxis yAxisId="right" orientation="right" domain={[1, 5]} fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    yAxisId="left"
                    dataKey="completionPercent"
                    name="Completion %"
                    fill="#99f6e4"
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="mood"
                    name="Mood (1-5)"
                    stroke="#0f766e"
                    strokeWidth={2}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 8. Goal Pace Chart (Actual vs Expected) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Goal Pace (Actual vs Expected)</CardTitle>
            <CardDescription>Compare real logged progress against yearly pace target</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.goalPace.length === 0 ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                Create yearly goals to track pace here.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.goalPace}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="title" fontSize={11} />
                  <YAxis domain={[0, 100]} fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="expectedPercent" name="Expected %" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="actualPercent" name="Actual %" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
