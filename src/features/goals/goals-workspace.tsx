'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Archive,
  ArrowUpRight,
  Ban,
  Calendar,
  Plus,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import type { GoalWithProgress } from '@/lib/services/goal-service';
import {
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABELS,
  GOAL_STATUSES,
  GOAL_TYPES,
  PRIORITIES,
  type AchievementRule,
  type GoalCategory,
  type GoalType,
  type Priority,
} from '@/types/domain';

interface GoalsWorkspaceProps {
  initialGoals: GoalWithProgress[];
  currentYear: number;
}

const PACE_BADGE: Record<
  GoalWithProgress['progress']['pace'],
  { label: string; variant: 'success' | 'warning' | 'danger' | 'secondary' | 'default' }
> = {
  achieved: { label: 'Achieved', variant: 'success' },
  on_track: { label: 'On track', variant: 'success' },
  slightly_behind: { label: 'Slightly behind', variant: 'warning' },
  behind: { label: 'Behind', variant: 'danger' },
  dropped: { label: 'Dropped', variant: 'secondary' },
};

export function GoalsWorkspace({ initialGoals, currentYear }: GoalsWorkspaceProps) {
  const router = useRouter();
  const [yearFilter, setYearFilter] = useState<string>(String(currentYear));
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);

  // Create Goal modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GoalCategory>('learning');
  const [type, setType] = useState<GoalType>('measurable');
  const [targetValue, setTargetValue] = useState('12');
  const [unit, setUnit] = useState('books');
  const [priority, setPriority] = useState<Priority>('medium');
  const [deadline, setDeadline] = useState(`${currentYear}-12-31`);
  const [ruleMode, setRuleMode] = useState<'total' | 'weekly_quota' | 'milestone_weight'>('total');
  const [sessionsPerWeek, setSessionsPerWeek] = useState('4');
  const [minPercent, setMinPercent] = useState('100');
  const [creating, setCreating] = useState(false);

  // Drop Goal dialog
  const [dropTarget, setDropTarget] = useState<GoalWithProgress | null>(null);
  const [dropReason, setDropReason] = useState('');
  const [dropping, setDropping] = useState(false);

  const filtered = useMemo(() => {
    return initialGoals.filter((item) => {
      if (!showArchived && item.goal.archived) return false;
      if (yearFilter !== 'all' && String(item.goal.year) !== yearFilter) return false;
      if (categoryFilter !== 'all' && item.goal.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.goal.status !== statusFilter) return false;
      return true;
    });
  }, [initialGoals, showArchived, yearFilter, categoryFilter, statusFilter]);

  const years = useMemo(() => {
    const set = new Set([currentYear, ...initialGoals.map((g) => g.goal.year)]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, initialGoals]);

  const summary = useMemo(() => {
    const active = initialGoals.filter((g) => !g.goal.archived && g.goal.status === 'active');
    return {
      activeCount: active.length,
      onTrack: active.filter(
        (g) => g.progress.pace === 'on_track' || g.progress.pace === 'achieved',
      ).length,
      behind: active.filter(
        (g) => g.progress.pace === 'behind' || g.progress.pace === 'slightly_behind',
      ).length,
      achieved: initialGoals.filter(
        (g) => !g.goal.archived && (g.goal.status === 'achieved' || g.progress.meetsAchievementRule),
      ).length,
    };
  }, [initialGoals]);

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast.error('Please enter a goal title');
      return;
    }

    let achievementRule: AchievementRule;
    if (type === 'milestone' || ruleMode === 'milestone_weight') {
      achievementRule = {
        mode: 'milestone_weight',
        minPercent: Math.min(100, Math.max(1, Number(minPercent) || 100)),
      };
    } else if (ruleMode === 'weekly_quota') {
      achievementRule = {
        mode: 'weekly_quota',
        sessionsPerWeek: Math.min(7, Math.max(1, Number(sessionsPerWeek) || 4)),
        minPercent: Math.min(100, Math.max(1, Number(minPercent) || 100)),
      };
    } else {
      achievementRule = {
        mode: 'total',
        minPercent: Math.min(100, Math.max(1, Number(minPercent) || 100)),
      };
    }

    setCreating(true);
    try {
      const res = await fetch('/api/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: Number(deadline.slice(0, 4)) || currentYear,
          title: title.trim(),
          description: description.trim() || null,
          category,
          type,
          targetValue: type === 'milestone' ? 100 : Math.max(1, Number(targetValue) || 1),
          unit: type === 'milestone' ? '%' : unit.trim() || null,
          achievementRule,
          deadline,
          priority,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Failed to create goal');
        return;
      }
      toast.success('Yearly goal created');
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      router.refresh();
    } catch {
      toast.error('Network error while creating goal');
    } finally {
      setCreating(false);
    }
  }

  async function handleArchiveGoal(item: GoalWithProgress) {
    try {
      const res = await fetch(`/api/goals/${item.goal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: !item.goal.archived }),
      });
      if (!res.ok) {
        toast.error('Could not update archive status');
        return;
      }
      toast.success(item.goal.archived ? 'Goal unarchived' : 'Goal archived');
      router.refresh();
    } catch {
      toast.error('Network error');
    }
  }

  async function handleConfirmDrop() {
    if (!dropTarget || !dropReason.trim()) {
      toast.error('Please enter a reason for dropping this goal.');
      return;
    }
    setDropping(true);
    try {
      const res = await fetch(`/api/goals/${dropTarget.goal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'dropped', dropReason: dropReason.trim() }),
      });
      if (!res.ok) {
        toast.error('Could not drop goal');
        return;
      }
      toast.success('Goal marked as dropped');
      setDropTarget(null);
      setDropReason('');
      router.refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setDropping(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Target className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Yearly Goals</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            All progress is automatically calculated from linked daily tasks, habits, and milestones.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Goal</span>
        </Button>
      </div>

      {/* Overview Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Active goals</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">{summary.activeCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">On track</p>
          <p className="text-2xl font-semibold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {summary.onTrack}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Needs attention</p>
          <p className="text-2xl font-semibold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {summary.behind}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Rule met / Achieved</p>
          <p className="text-2xl font-semibold tabular-nums mt-1 text-primary">{summary.achieved}</p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
          <Select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
          >
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All categories</option>
            {GOAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GOAL_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            {GOAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>

          <label className="flex items-center gap-2 text-sm cursor-pointer px-1">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <span>Show archived</span>
          </label>
        </div>
      </Card>

      {/* Goals Grid */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <Target className="h-10 w-10 text-muted-foreground mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-medium">No goals match your filters</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Create a measurable, habit-based, or milestone-based yearly goal and link daily tasks to watch progress update automatically.
          </p>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Yearly Goal</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const { goal, progress, milestones } = item;
            const paceInfo = PACE_BADGE[progress.pace];
            return (
              <Card key={goal.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary">{GOAL_CATEGORY_LABELS[goal.category]}</Badge>
                      <Badge variant="outline">{goal.type}</Badge>
                      <Badge variant={paceInfo.variant}>{paceInfo.label}</Badge>
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">{goal.year}</span>
                  </div>
                  <CardTitle className="pt-2 text-lg">
                    <Link href={`/goals/${goal.id}`} className="hover:text-primary transition-colors">
                      {goal.title}
                    </Link>
                  </CardTitle>
                  {goal.description && (
                    <CardDescription className="line-clamp-2">{goal.description}</CardDescription>
                  )}
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Calculated Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium tabular-nums">
                        {progress.actualValue} / {progress.targetValue} {goal.unit ?? ''}
                      </span>
                      <span className="font-semibold tabular-nums text-primary">
                        {progress.progressPercent}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{ width: `${progress.progressPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Expected by today: {progress.expectedPercent}%</span>
                      <span>{progress.ruleSummary}</span>
                    </div>
                  </div>

                  {/* Metadata */}
                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Due {goal.deadline}
                    </span>
                    {progress.projectedFinishDate && (
                      <span className="inline-flex items-center gap-1">
                        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                        Est. finish {progress.projectedFinishDate}
                      </span>
                    )}
                    {milestones.length > 0 && (
                      <span>
                        {milestones.filter((m) => m.status === 'completed').length}/{milestones.length}{' '}
                        milestones
                      </span>
                    )}
                  </div>

                  {goal.status === 'dropped' && goal.dropReason && (
                    <p className="text-xs rounded-lg bg-muted px-3 py-2 text-muted-foreground">
                      Dropped reason: {goal.dropReason}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-border">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleArchiveGoal(item)}
                        title={goal.archived ? 'Unarchive' : 'Archive'}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{goal.archived ? 'Unarchive' : 'Archive'}</span>
                      </Button>
                      {goal.status !== 'dropped' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDropTarget(item)}
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Drop</span>
                        </Button>
                      )}
                    </div>
                    <Link
                      href={`/goals/${goal.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <span>Details & milestones</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Goal Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Yearly Goal"
        description="Progress is automatically computed from linked tasks, habits, and milestones."
      >
        <form onSubmit={handleCreateGoal} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="goal-title" className="text-sm font-medium">
              Goal title *
            </label>
            <Input
              id="goal-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Read 24 books or Gym 200 days"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="goal-desc" className="text-sm font-medium">
              Description
            </label>
            <Textarea
              id="goal-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Why this matters this year"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="goal-cat" className="text-sm font-medium">
                Category
              </label>
              <Select
                id="goal-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as GoalCategory)}
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GOAL_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-type" className="text-sm font-medium">
                Goal type
              </label>
              <Select
                id="goal-type"
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as GoalType;
                  setType(nextType);
                  if (nextType === 'milestone') setRuleMode('milestone_weight');
                  else if (nextType === 'habit') setRuleMode('weekly_quota');
                  else setRuleMode('total');
                }}
              >
                {GOAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {type !== 'milestone' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="goal-target" className="text-sm font-medium">
                  Target value
                </label>
                <Input
                  id="goal-target"
                  type="number"
                  min={1}
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="goal-unit" className="text-sm font-medium">
                  Unit
                </label>
                <Input
                  id="goal-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="books, sessions, km"
                />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Achievement Rule
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="goal-rule-mode" className="text-xs font-medium">
                  Evaluation mode
                </label>
                <Select
                  id="goal-rule-mode"
                  value={ruleMode}
                  onChange={(e) =>
                    setRuleMode(e.target.value as 'total' | 'weekly_quota' | 'milestone_weight')
                  }
                >
                  <option value="total">Total target reached</option>
                  <option value="weekly_quota">Weekly quota (e.g., 4x/week)</option>
                  <option value="milestone_weight">Weighted milestones</option>
                </Select>
              </div>

              {ruleMode === 'weekly_quota' ? (
                <div className="space-y-1">
                  <label htmlFor="goal-weekly-quota" className="text-xs font-medium">
                    Sessions/week cap
                  </label>
                  <Input
                    id="goal-weekly-quota"
                    type="number"
                    min={1}
                    max={7}
                    value={sessionsPerWeek}
                    onChange={(e) => setSessionsPerWeek(e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label htmlFor="goal-min-pct" className="text-xs font-medium">
                    Min % to achieve
                  </label>
                  <Input
                    id="goal-min-pct"
                    type="number"
                    min={50}
                    max={100}
                    value={minPercent}
                    onChange={(e) => setMinPercent(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="goal-deadline" className="text-sm font-medium">
                Deadline
              </label>
              <Input
                id="goal-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="goal-priority" className="text-sm font-medium">
                Priority
              </label>
              <Select
                id="goal-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Goal'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Drop Goal Dialog */}
      <Dialog
        open={Boolean(dropTarget)}
        onClose={() => setDropTarget(null)}
        title={`Drop "${dropTarget?.goal.title}"?`}
        description="Record why you're dropping this goal so your year-end reflection captures the context."
      >
        <div className="space-y-4">
          <Textarea
            rows={3}
            value={dropReason}
            onChange={(e) => setDropReason(e.target.value)}
            placeholder="e.g., Priorities shifted to health and career transition"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDropTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDrop} disabled={dropping}>
              {dropping ? 'Dropping...' : 'Confirm Drop'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
