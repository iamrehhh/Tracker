'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import type { getGoalDetail } from '@/lib/services/goal-service';
import {
  GOAL_CATEGORY_LABELS,
  MILESTONE_PERIODS,
  type MilestonePeriod,
  type MilestoneStatus,
} from '@/types/domain';

type GoalDetailData = NonNullable<Awaited<ReturnType<typeof getGoalDetail>>>;

export function GoalDetailView({ detail }: { detail: GoalDetailData }) {
  const router = useRouter();
  const { goal, milestones, progress, linkedTasks, recentLogs } = detail;

  const [mTitle, setMTitle] = useState('');
  const [mPeriod, setMPeriod] = useState<MilestonePeriod>('month');
  const [mStart, setMStart] = useState(`${goal.year}-01-01`);
  const [mEnd, setMEnd] = useState(`${goal.year}-03-31`);
  const [mWeight, setMWeight] = useState('1');
  const [addingMilestone, setAddingMilestone] = useState(false);

  async function handleAddMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (mTitle.trim().length < 2) {
      toast.error('Enter a milestone title');
      return;
    }
    setAddingMilestone(true);
    try {
      const res = await fetch(`/api/goals/${goal.id}/milestones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: mTitle.trim(),
          period: mPeriod,
          startDate: mStart,
          endDate: mEnd,
          weight: Math.max(0.1, Number(mWeight) || 1),
        }),
      });
      if (!res.ok) {
        toast.error('Could not add milestone');
        return;
      }
      toast.success('Milestone added');
      setMTitle('');
      router.refresh();
    } finally {
      setAddingMilestone(false);
    }
  }

  async function toggleMilestone(milestoneId: string, currentStatus: MilestoneStatus) {
    const nextStatus: MilestoneStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    const res = await fetch(`/api/goals/${goal.id}/milestones`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ milestoneId, status: nextStatus }),
    });
    if (!res.ok) {
      toast.error('Failed to update milestone');
      return;
    }
    toast.success(nextStatus === 'completed' ? 'Milestone completed' : 'Milestone reopened');
    router.refresh();
  }

  async function deleteMilestone(milestoneId: string) {
    const res = await fetch(`/api/goals/${goal.id}/milestones?milestoneId=${milestoneId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      toast.error('Failed to delete milestone');
      return;
    }
    toast.success('Milestone removed');
    router.refresh();
  }

  const taskMap = new Map(linkedTasks.map((t) => [t.id, t]));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Goals</span>
        </Link>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{GOAL_CATEGORY_LABELS[goal.category]}</Badge>
          <Badge variant="outline">{goal.type}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{goal.title}</CardTitle>
          {goal.description && <CardDescription>{goal.description}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium tabular-nums">
                {progress.actualValue} / {progress.targetValue} {goal.unit ?? ''}
              </span>
              <span className="text-lg font-semibold text-primary tabular-nums">
                {progress.progressPercent}%
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progress.progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span>Expected by today: {progress.expectedPercent}%</span>
              <span>Rule: {progress.ruleSummary}</span>
              {progress.projectedFinishDate && (
                <span>Projected finish: {progress.projectedFinishDate}</span>
              )}
              <span>Deadline: {goal.deadline}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Milestones & Check-ins</CardTitle>
            <CardDescription>
              Break this yearly goal into quarterly, monthly, or weekly targets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddMilestone} className="space-y-3 rounded-xl bg-muted/40 p-3">
              <Input
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Milestone title (e.g., Q1: Read 6 books)"
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Select
                  aria-label="Milestone period"
                  value={mPeriod}
                  onChange={(e) => setMPeriod(e.target.value as MilestonePeriod)}
                >
                  {MILESTONE_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
                <Input
                  type="date"
                  aria-label="Start date"
                  value={mStart}
                  onChange={(e) => setMStart(e.target.value)}
                />
                <Input
                  type="date"
                  aria-label="End date"
                  value={mEnd}
                  onChange={(e) => setMEnd(e.target.value)}
                />
                <Input
                  type="number"
                  step="0.5"
                  min={0.5}
                  aria-label="Weight"
                  value={mWeight}
                  onChange={(e) => setMWeight(e.target.value)}
                  placeholder="Weight"
                />
              </div>
              <Button size="sm" type="submit" disabled={addingMilestone}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Milestone</span>
              </Button>
            </form>

            {milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground">No milestones added yet.</p>
            ) : (
              <ul className="space-y-2">
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border p-3"
                  >
                    <button
                      type="button"
                      onClick={() => toggleMilestone(m.id, m.status)}
                      className="flex items-start gap-2.5 text-left cursor-pointer flex-1"
                    >
                      {m.status === 'completed' ? (
                        <CheckCircle2
                          className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div>
                        <p
                          className={`text-sm font-medium ${m.status === 'completed' ? 'line-through text-muted-foreground' : ''}`}
                        >
                          {m.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {m.period} · {m.startDate} → {m.endDate} · weight {m.weight}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMilestone(m.id)}
                      aria-label="Delete milestone"
                      className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Linked Task Activity</CardTitle>
            <CardDescription>
              Recent daily logs contributing automatically to this goal.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Link tasks to this goal on the Today page to see contributions here.
              </p>
            ) : (
              <ul className="space-y-2 max-h-96 overflow-y-auto">
                {recentLogs.map((log) => {
                  const task = taskMap.get(log.taskId);
                  return (
                    <li
                      key={log.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{task?.title ?? 'Task'}</p>
                        <p className="text-xs text-muted-foreground">
                          {log.date} · +{task?.contributionValue ?? '1'} {goal.unit ?? 'unit'} (
                          {log.completionPercent}%)
                        </p>
                      </div>
                      <Badge
                        variant={
                          log.status === 'done'
                            ? 'success'
                            : log.status === 'partial'
                              ? 'warning'
                              : log.status === 'missed'
                                ? 'danger'
                                : 'secondary'
                        }
                      >
                        {log.status}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
