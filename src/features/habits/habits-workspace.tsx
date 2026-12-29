'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, Circle, Flame, Plus, Repeat, Trash2, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import type { GoalWithProgress } from '@/lib/services/goal-service';
import type { HabitsDashboardData } from '@/lib/services/habit-service';

const WEEKDAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 0, label: 'Sun' },
];

interface HabitsWorkspaceProps {
  initialData: HabitsDashboardData;
  activeGoals: GoalWithProgress[];
}

export function HabitsWorkspace({ initialData, activeGoals }: HabitsWorkspaceProps) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [goalId, setGoalId] = useState('');
  const [scheduleType, setScheduleType] = useState<'daily' | 'weekdays' | 'times_per_week'>(
    'daily',
  );
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [targetPerPeriod, setTargetPerPeriod] = useState('4');
  const [creating, setCreating] = useState(false);

  async function refresh() {
    const res = await fetch('/api/habits');
    if (res.ok) {
      setData(await res.json());
    }
    router.refresh();
  }

  async function handleCreateHabit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          goalId: goalId || null,
          scheduleType,
          weekdays: scheduleType === 'weekdays' ? weekdays : null,
          targetPerPeriod: scheduleType === 'times_per_week' ? Number(targetPerPeriod) || 3 : 1,
          startDate: data.todayDate,
        }),
      });
      if (!res.ok) {
        toast.error('Failed to create habit');
        return;
      }
      setTitle('');
      setGoalId('');
      setCreateOpen(false);
      toast.success('Habit added');
      await refresh();
    } finally {
      setCreating(false);
    }
  }

  async function toggleHabitToday(habitId: string, currentlyDone: boolean) {
    const res = await fetch(`/api/habits/${habitId}/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: data.todayDate,
        done: !currentlyDone,
      }),
    });
    if (!res.ok) {
      toast.error('Could not log habit');
      return;
    }
    toast.success(!currentlyDone ? 'Habit checked off for today' : 'Habit unchecked');
    await refresh();
  }

  async function deleteHabit(habitId: string) {
    const res = await fetch(`/api/habits/${habitId}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete habit');
      return;
    }
    toast.success('Habit deleted');
    await refresh();
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Repeat className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Habit Tracker</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Schedule-aware streaks (never broken on off-days) and contribution heatmaps.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Habit</span>
        </Button>
      </div>

      {/* Overall Contribution Heatmap */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Overall Habit Consistency (Last 18 Weeks)</CardTitle>
          <CardDescription>Darker cells indicate more habits completed on that day.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <div className="grid grid-flow-col grid-rows-7 gap-1 w-max">
              {data.overallHeatmap.map((cell) => {
                const ratio =
                  cell.totalHabits > 0 ? cell.count / cell.totalHabits : 0;
                const colorClass =
                  cell.count === 0
                    ? 'bg-muted'
                    : ratio >= 0.8
                      ? 'bg-emerald-600 dark:bg-emerald-500'
                      : ratio >= 0.4
                        ? 'bg-emerald-400 dark:bg-emerald-700'
                        : 'bg-emerald-200 dark:bg-emerald-900';
                return (
                  <div
                    key={cell.date}
                    title={`${cell.date}: ${cell.count}/${cell.totalHabits} habits`}
                    className={`h-3.5 w-3.5 rounded-[3px] ${colorClass}`}
                  />
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Habits List */}
      {data.habits.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <Repeat className="h-10 w-10 text-muted-foreground mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-medium">No habits tracked yet</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Create daily, specific-weekday, or X-times-per-week habits and optionally link them to a yearly goal.
          </p>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create First Habit</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.habits.map(({ habit, goalTitle, streaks, heatmapDays }) => (
            <Card key={habit.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleHabitToday(habit.id, streaks.doneToday)}
                    className="flex items-start gap-3 text-left flex-1 cursor-pointer"
                  >
                    {streaks.doneToday ? (
                      <CheckCircle2
                        className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-6 w-6 text-muted-foreground shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <CardTitle className="text-base">{habit.title}</CardTitle>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <Badge variant="outline">
                          {habit.scheduleType === 'times_per_week'
                            ? `${habit.targetPerPeriod}x/week`
                            : habit.scheduleType}
                        </Badge>
                        {goalTitle && <Badge variant="default">Goal: {goalTitle}</Badge>}
                      </div>
                    </div>
                  </button>

                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete habit"
                    onClick={() => void deleteHabit(habit.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-4 gap-2 text-center rounded-xl bg-muted/40 p-2.5">
                  <div>
                    <p className="text-[11px] text-muted-foreground flex items-center justify-center gap-1">
                      <Flame className="h-3 w-3 text-amber-500" aria-hidden="true" />
                      <span>Streak</span>
                    </p>
                    <p className="text-sm font-semibold tabular-nums">
                      {streaks.currentStreak}
                      {streaks.streakUnit === 'weeks' ? 'w' : 'd'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground flex items-center justify-center gap-1">
                      <Trophy className="h-3 w-3 text-primary" aria-hidden="true" />
                      <span>Best</span>
                    </p>
                    <p className="text-sm font-semibold tabular-nums">
                      {streaks.longestStreak}
                      {streaks.streakUnit === 'weeks' ? 'w' : 'd'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">7d</p>
                    <p className="text-sm font-semibold tabular-nums">
                      {streaks.weeklyConsistencyPercent}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">30d</p>
                    <p className="text-sm font-semibold tabular-nums">
                      {streaks.monthlyConsistencyPercent}%
                    </p>
                  </div>
                </div>

                {/* Per-habit GitHub-style Heatmap */}
                <div className="overflow-x-auto">
                  <div className="grid grid-flow-col grid-rows-7 gap-1 w-max">
                    {heatmapDays.map((cell) => (
                      <div
                        key={cell.date}
                        title={`${cell.date}: ${cell.done ? 'Done' : 'Not logged'}`}
                        className={`h-2.5 w-2.5 rounded-[2px] ${
                          cell.done ? 'bg-primary' : 'bg-muted'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* New Habit Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Habit"
        description="Link to a yearly goal if completions should automatically advance that goal."
      >
        <form onSubmit={handleCreateHabit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="hab-title" className="text-sm font-medium">
              Habit name *
            </label>
            <Input
              id="hab-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Gym workout, 10m meditation, Read 20 pages"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="hab-goal" className="text-sm font-medium">
              Linked Yearly Goal (optional)
            </label>
            <Select
              id="hab-goal"
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
            >
              <option value="">None</option>
              {activeGoals.map(({ goal }) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="hab-sched" className="text-sm font-medium">
              Schedule
            </label>
            <Select
              id="hab-sched"
              value={scheduleType}
              onChange={(e) =>
                setScheduleType(e.target.value as 'daily' | 'weekdays' | 'times_per_week')
              }
            >
              <option value="daily">Daily</option>
              <option value="weekdays">Specific weekdays</option>
              <option value="times_per_week">X times per week</option>
            </Select>
          </div>

          {scheduleType === 'weekdays' && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Active days</span>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleWeekday(w.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium border cursor-pointer ${
                      weekdays.includes(w.id)
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {scheduleType === 'times_per_week' && (
            <div className="space-y-1.5">
              <label htmlFor="hab-tpw" className="text-sm font-medium">
                Target times per week
              </label>
              <Input
                id="hab-tpw"
                type="number"
                min={1}
                max={7}
                value={targetPerPeriod}
                onChange={(e) => setTargetPerPeriod(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Habit'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
