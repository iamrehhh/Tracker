'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  GripVertical,
  History,
  Lock,
  Minus,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { triggerStartFocus } from '@/components/layout/focus-timer-widget';
import { ProgressRing } from '@/components/shared/progress-ring';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import {
  buildPresetRecurrenceRule,
  describeRecurrenceRule,
} from '@/lib/engine/recurrence';
import { addDaysToDateString } from '@/lib/engine/timezone';
import { enqueueOfflineMutation } from '@/lib/offline/sync-queue';
import type { GoalWithProgress } from '@/lib/services/goal-service';
import type { DayPlannerData, TaskWithLog } from '@/lib/services/task-service';
import { formatDurationMinutes } from '@/lib/utils';
import {
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABELS,
  PRIORITIES,
  type GoalCategory,
  type Priority,
  type TaskStatus,
} from '@/types/domain';

interface TodayWorkspaceProps {
  initialData: DayPlannerData;
  activeGoals: GoalWithProgress[];
  workloadLimitMinutes: number;
  eodSummaryTime: string;
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; badgeVariant: 'success' | 'warning' | 'danger' | 'secondary' | 'outline' }
> = {
  done: { label: 'Done', badgeVariant: 'success' },
  partial: { label: 'Partial', badgeVariant: 'warning' },
  skipped: { label: 'Skipped', badgeVariant: 'secondary' },
  missed: { label: 'Missed', badgeVariant: 'danger' },
  pending: { label: 'Pending', badgeVariant: 'outline' },
};

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function TodayWorkspace({
  initialData,
  activeGoals,
  workloadLimitMinutes,
  eodSummaryTime,
}: TodayWorkspaceProps) {
  const router = useRouter();
  const [data, setData] = useState<DayPlannerData>(initialData);
  const [groupBy, setGroupBy] = useState<'priority' | 'time'>('priority');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(
    initialData.tasks[0]?.task.id ?? null,
  );

  // Quick add state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('medium');
  const [quickGoalId, setQuickGoalId] = useState<string>('');
  const [quickMinutes, setQuickMinutes] = useState('30');
  const [addingQuick, setAddingQuick] = useState(false);

  // Full task create/edit dialog
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskWithLog | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<GoalCategory>('personal');
  const [formPriority, setFormPriority] = useState<Priority>('medium');
  const [formEstMinutes, setFormEstMinutes] = useState('30');
  const [formContribution, setFormContribution] = useState('1');
  const [formGoalId, setFormGoalId] = useState('');
  const [formMilestoneId, setFormMilestoneId] = useState('');
  const [formDate, setFormDate] = useState(initialData.date);
  const [formTime, setFormTime] = useState('');
  const [formRecurrencePreset, setFormRecurrencePreset] = useState<
    'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom'
  >('none');
  const [formCustomRrule, setFormCustomRrule] = useState('');
  const [formReminderOffset, setFormReminderOffset] = useState<string>('');
  const [formNotes, setFormNotes] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  // Recurring edit/delete scope prompt
  const [recurringActionPrompt, setRecurringActionPrompt] = useState<{
    kind: 'save' | 'delete';
    item: TaskWithLog;
    payload?: Record<string, unknown>;
  } | null>(null);

  // Partial completion modal
  const [partialTarget, setPartialTarget] = useState<TaskWithLog | null>(null);
  const [partialPercent, setPartialPercent] = useState(50);

  // Audit history toggle
  const [showAudits, setShowAudits] = useState(false);

  // Drag reorder state
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  // Touch swipe tracking
  const touchStartX = useRef<number | null>(null);

  const refreshDay = useCallback(
    async (dateStr = data.date) => {
      const res = await fetch(`/api/tasks?date=${dateStr}`);
      if (res.ok) {
        const next: DayPlannerData = await res.json();
        setData(next);
      }
    },
    [data.date],
  );

  function navigateDate(nextDate: string) {
    router.push(`/today?date=${nextDate}`);
  }

  const updateStatus = useCallback(
    async (item: TaskWithLog, nextStatus: TaskStatus, completionPercent?: number) => {
      if (data.isLocked) {
        toast.error('This past day is locked after your grace period.');
        return;
      }

      const prevStatus = item.effectiveStatus;
      const prevPercent = item.effectiveCompletionPercent;

      // Optimistic update
      setData((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.task.id === item.task.id
            ? {
                ...t,
                effectiveStatus: nextStatus,
                effectiveCompletionPercent:
                  nextStatus === 'done'
                    ? 100
                    : nextStatus === 'partial'
                      ? (completionPercent ?? 50)
                      : 0,
              }
            : t,
        ),
      }));

      try {
        const res = await fetch(`/api/tasks/${item.task.id}/log`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: data.date,
            status: nextStatus,
            completionPercent,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error ?? 'Failed to update status');
          await refreshDay();
          return;
        }

        toast.success(`Marked "${item.task.title}" as ${STATUS_META[nextStatus].label}`, {
          action: {
            label: 'Undo',
            onClick: async () => {
              await fetch(`/api/tasks/${item.task.id}/log`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  date: data.date,
                  status: prevStatus,
                  completionPercent: prevPercent,
                  auditReason: 'Undo status change',
                }),
              });
              await refreshDay();
            },
          },
        });
        await refreshDay();
      } catch {
        enqueueOfflineMutation({
          url: `/api/tasks/${item.task.id}/log`,
          method: 'PUT',
          body: JSON.stringify({
            date: data.date,
            status: nextStatus,
            completionPercent,
          }),
        });
        toast.info('Saved offline — will sync when online');
      }
    },
    [data.date, data.isLocked, refreshDay],
  );

  // Keyboard shortcuts (ignoring active inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '[') {
        navigateDate(addDaysToDateString(data.date, -1));
        return;
      }
      if (e.key === ']') {
        navigateDate(addDaysToDateString(data.date, 1));
        return;
      }

      if (data.tasks.length === 0) return;
      const currentIdx = data.tasks.findIndex((t) => t.task.id === selectedTaskId);

      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = Math.min(data.tasks.length - 1, currentIdx + 1);
        setSelectedTaskId(data.tasks[nextIdx].task.id);
        return;
      }
      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = Math.max(0, currentIdx - 1);
        setSelectedTaskId(data.tasks[prevIdx].task.id);
        return;
      }

      const selected = data.tasks[currentIdx];
      if (!selected) return;

      if (e.key === '1') void updateStatus(selected, 'done');
      else if (e.key === '2') {
        setPartialTarget(selected);
        setPartialPercent(selected.effectiveCompletionPercent || 50);
      } else if (e.key === '3') void updateStatus(selected, 'skipped');
      else if (e.key === '4') void updateStatus(selected, 'missed');
      else if (e.key === '5') void updateStatus(selected, 'pending');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    setAddingQuick(true);
    try {
      const linkedGoal = activeGoals.find((g) => g.goal.id === quickGoalId);
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: quickTitle.trim(),
          priority: quickPriority,
          category: linkedGoal?.goal.category ?? 'personal',
          goalId: quickGoalId || null,
          estimatedMinutes: Math.max(5, Number(quickMinutes) || 30),
          contributionValue: 1,
          scheduledDate: data.date,
        }),
      });
      if (!res.ok) {
        toast.error('Failed to add task');
        return;
      }
      setQuickTitle('');
      toast.success('Task added');
      await refreshDay();
    } finally {
      setAddingQuick(false);
    }
  }

  function openCreateDialog() {
    setEditingTask(null);
    setFormTitle('');
    setFormCategory('personal');
    setFormPriority('medium');
    setFormEstMinutes('30');
    setFormContribution('1');
    setFormGoalId('');
    setFormMilestoneId('');
    setFormDate(data.date);
    setFormTime('');
    setFormRecurrencePreset('none');
    setFormCustomRrule('');
    setFormReminderOffset('');
    setFormNotes('');
    setTaskDialogOpen(true);
  }

  function openEditDialog(item: TaskWithLog) {
    setEditingTask(item);
    setFormTitle(item.task.title);
    setFormCategory(item.task.category);
    setFormPriority(item.task.priority);
    setFormEstMinutes(String(item.task.estimatedMinutes));
    setFormContribution(String(item.task.contributionValue));
    setFormGoalId(item.task.goalId ?? '');
    setFormMilestoneId(item.task.milestoneId ?? '');
    setFormDate(item.occurrenceDate);
    setFormTime(item.task.scheduledTime ?? '');
    if (!item.task.recurrenceRule) {
      setFormRecurrencePreset('none');
      setFormCustomRrule('');
    } else if (item.task.recurrenceRule.startsWith('FREQ=DAILY')) {
      setFormRecurrencePreset('daily');
      setFormCustomRrule(item.task.recurrenceRule);
    } else if (item.task.recurrenceRule.includes('BYDAY=MO,TU,WE,TH,FR')) {
      setFormRecurrencePreset('weekdays');
      setFormCustomRrule(item.task.recurrenceRule);
    } else {
      setFormRecurrencePreset('custom');
      setFormCustomRrule(item.task.recurrenceRule);
    }
    setFormReminderOffset(
      item.task.reminderOffsetMinutes !== null && item.task.reminderOffsetMinutes !== undefined
        ? String(item.task.reminderOffsetMinutes)
        : '',
    );
    setFormNotes(item.task.notes ?? '');
    setTaskDialogOpen(true);
  }

  async function submitTaskUpdate(
    item: TaskWithLog | null,
    payload: Record<string, unknown>,
    scope?: 'single' | 'future',
  ) {
    setSavingTask(true);
    try {
      const body =
        item && scope
          ? { ...payload, occurrenceDate: item.occurrenceDate, scope }
          : payload;
      const res = await fetch(item ? `/api/tasks/${item.task.id}` : '/api/tasks', {
        method: item ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        toast.error('Failed to save task');
        return;
      }
      toast.success(item ? 'Task updated' : 'Task created');
      setTaskDialogOpen(false);
      setRecurringActionPrompt(null);
      await refreshDay();
    } finally {
      setSavingTask(false);
    }
  }

  async function handleSaveFullTask(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim()) {
      toast.error('Task title is required');
      return;
    }

    const recurrenceRule =
      formRecurrencePreset === 'custom'
        ? formCustomRrule.trim() || null
        : buildPresetRecurrenceRule(formRecurrencePreset, formDate);

    const payload = {
      title: formTitle.trim(),
      category: formCategory,
      priority: formPriority,
      estimatedMinutes: Math.max(1, Number(formEstMinutes) || 30),
      contributionValue: Math.max(0.1, Number(formContribution) || 1),
      goalId: formGoalId || null,
      milestoneId: formMilestoneId || null,
      scheduledDate: formDate,
      scheduledTime: formTime || null,
      recurrenceRule,
      reminderOffsetMinutes:
        formTime && formReminderOffset !== '' ? Number(formReminderOffset) : null,
      notes: formNotes.trim() || null,
    };

    if (editingTask?.task.recurrenceRule) {
      setRecurringActionPrompt({ kind: 'save', item: editingTask, payload });
      return;
    }

    await submitTaskUpdate(editingTask, payload);
  }

  async function executeDeleteTask(item: TaskWithLog, scope: 'single' | 'future' | 'all') {
    const query =
      scope === 'all'
        ? ''
        : `?occurrenceDate=${item.occurrenceDate}&scope=${scope}`;
    const res = await fetch(`/api/tasks/${item.task.id}${query}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete task');
      return;
    }
    toast.success('Task deleted');
    setRecurringActionPrompt(null);
    await refreshDay();
  }

  async function handleDeleteTask(item: TaskWithLog) {
    if (item.task.recurrenceRule) {
      setRecurringActionPrompt({ kind: 'delete', item });
      return;
    }
    await executeDeleteTask(item, 'all');
  }

  async function handleRescheduleTomorrow(item: TaskWithLog) {
    const tomorrow = addDaysToDateString(data.date, 1);
    const res = await fetch(`/api/tasks/${item.task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduledDate: tomorrow }),
    });
    if (!res.ok) {
      toast.error('Could not move task');
      return;
    }
    toast.success(`Moved "${item.task.title}" to ${tomorrow}`);
    await refreshDay();
  }

  async function persistOrder(nextTasks: TaskWithLog[]) {
    setData((prev) => ({ ...prev, tasks: nextTasks }));
    await fetch('/api/tasks/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedTaskIds: nextTasks.map((t) => t.task.id) }),
    });
  }

  async function moveTaskOrder(taskId: string, direction: -1 | 1) {
    const idx = data.tasks.findIndex((t) => t.task.id === taskId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= data.tasks.length) return;
    const copy = [...data.tasks];
    const [removed] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, removed);
    await persistOrder(copy);
  }

  async function handleDropOnTask(targetTaskId: string) {
    if (!draggedTaskId || draggedTaskId === targetTaskId) return;
    const fromIdx = data.tasks.findIndex((t) => t.task.id === draggedTaskId);
    const toIdx = data.tasks.findIndex((t) => t.task.id === targetTaskId);
    if (fromIdx < 0 || toIdx < 0) return;
    const copy = [...data.tasks];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setDraggedTaskId(null);
    await persistOrder(copy);
  }

  const groupedSections = useMemo(() => {
    if (groupBy === 'time') {
      const sorted = [...data.tasks].sort((a, b) => {
        const ta = a.task.scheduledTime ?? '99:99';
        const tb = b.task.scheduledTime ?? '99:99';
        if (ta !== tb) return ta.localeCompare(tb);
        return a.task.sortOrder - b.task.sortOrder;
      });
      const scheduled = sorted.filter((t) => Boolean(t.task.scheduledTime));
      const unscheduled = sorted.filter((t) => !t.task.scheduledTime);
      const groups: { key: string; title: string; items: TaskWithLog[] }[] = [];
      if (scheduled.length > 0) groups.push({ key: 'timed', title: 'Scheduled by time', items: scheduled });
      if (unscheduled.length > 0) groups.push({ key: 'anytime', title: 'Anytime today', items: unscheduled });
      return groups;
    }

    const groups: { key: string; title: string; items: TaskWithLog[] }[] = [
      { key: 'high', title: 'High Priority', items: [] },
      { key: 'medium', title: 'Medium Priority', items: [] },
      { key: 'low', title: 'Low Priority', items: [] },
    ];
    for (const item of data.tasks) {
      groups[PRIORITY_ORDER[item.task.priority]].items.push(item);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [data.tasks, groupBy]);

  const selectedGoalForForm = activeGoals.find((g) => g.goal.id === formGoalId);

  return (
    <div className="space-y-6">
      {/* Header & Date Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous day"
            onClick={() => navigateDate(addDaysToDateString(data.date, -1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight tabular-nums">
                {data.date === data.todayDate ? 'Today' : data.date}
              </h1>
              {data.date === data.todayDate && (
                <Badge variant="default">{data.date}</Badge>
              )}
              {data.isLocked && (
                <Badge variant="secondary">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Locked</span>
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Shortcuts: 1 Done · 2 Partial · 3 Skip · 4 Miss · 5 Pending · [ / ] change day
            </p>
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next day"
            onClick={() => navigateDate(addDaysToDateString(data.date, 1))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          {data.date !== data.todayDate && (
            <Button variant="ghost" size="sm" onClick={() => navigateDate(data.todayDate)}>
              Jump to Today
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/reviews?date=${data.date}`}>
            <Button variant="outline">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>EOD Review ({eodSummaryTime})</span>
            </Button>
          </Link>
          <Button onClick={openCreateDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Task</span>
          </Button>
        </div>
      </div>

      {/* Simple Dashboard Overview Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 flex items-center gap-5">
          <ProgressRing percent={data.stats.completionPercent} />
          <div className="space-y-1 text-sm">
            <p className="font-semibold">
              {data.stats.doneCount} done · {data.stats.partialCount} partial
            </p>
            <p className="text-xs text-muted-foreground">
              {data.stats.pendingCount} pending · {data.stats.skippedCount} skipped ·{' '}
              {data.stats.missedCount} missed
            </p>
            <p className="text-xs text-muted-foreground flex items-center gap-1 pt-0.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Planned {formatDurationMinutes(data.stats.totalEstimatedMinutes)} · Actual{' '}
                {formatDurationMinutes(data.stats.totalActualMinutes)}
              </span>
            </p>
          </div>
        </Card>

        <Card className="lg:col-span-2 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Target className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Active Yearly Goals</span>
            </h2>
            <Link href="/goals" className="text-xs text-primary hover:underline">
              View all goals
            </Link>
          </div>
          {activeGoals.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No active yearly goals yet. Create one in Goals and link tasks here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeGoals.slice(0, 4).map(({ goal, progress }) => (
                <Link
                  key={goal.id}
                  href={`/goals/${goal.id}`}
                  className="rounded-xl border border-border p-2.5 hover:bg-muted/50 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate">{goal.title}</span>
                    <span className="tabular-nums font-semibold text-primary">
                      {progress.progressPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${progress.progressPercent}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Workload Warning Banner */}
      {data.stats.exceedsWorkloadLimit && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Planned workload ({formatDurationMinutes(data.stats.totalEstimatedMinutes)}) exceeds your
              realistic daily limit of {formatDurationMinutes(workloadLimitMinutes)}. Consider moving
              lower-priority tasks to tomorrow.
            </span>
          </div>
        </div>
      )}

      {/* Quick Add Input */}
      {!data.isLocked && (
        <Card className="p-4">
          <form onSubmit={handleQuickAdd} className="flex flex-col sm:flex-row gap-2.5">
            <Input
              aria-label="Quick add task"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add a task for this day (press Enter)..."
              className="flex-1"
            />
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <Select
                aria-label="Quick add priority"
                value={quickPriority}
                onChange={(e) => setQuickPriority(e.target.value as Priority)}
                className="w-28"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Quick add linked goal"
                value={quickGoalId}
                onChange={(e) => setQuickGoalId(e.target.value)}
                className="w-44"
              >
                <option value="">No linked goal</option>
                {activeGoals.map(({ goal }) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </Select>
              <Input
                type="number"
                aria-label="Estimated minutes"
                min={5}
                max={480}
                value={quickMinutes}
                onChange={(e) => setQuickMinutes(e.target.value)}
                className="w-20"
                title="Estimated minutes"
              />
              <Button type="submit" disabled={addingQuick}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Task List Header Controls */}
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setGroupBy('priority')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              groupBy === 'priority' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            Group by Priority
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('time')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              groupBy === 'time' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            Group by Time
          </button>
        </div>

        {data.audits.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowAudits((v) => !v)}>
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Audit log ({data.audits.length})</span>
          </Button>
        )}
      </div>

      {/* Grouped Tasks */}
      {data.tasks.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <p className="text-base font-medium">No tasks scheduled for {data.date}</p>
          <p className="text-sm text-muted-foreground">
            Use the quick-add bar above or create a full task linked to one of your yearly goals.
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {groupedSections.map((group) => (
            <section key={group.key} className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">
                {group.title} ({group.items.length})
              </h2>
              <div className="space-y-2">
                {group.items.map((item) => {
                  const statusMeta = STATUS_META[item.effectiveStatus];
                  const isSelected = selectedTaskId === item.task.id;
                  return (
                    <div
                      key={item.task.id}
                      draggable={!data.isLocked}
                      onDragStart={() => setDraggedTaskId(item.task.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => void handleDropOnTask(item.task.id)}
                      onClick={() => setSelectedTaskId(item.task.id)}
                      onTouchStart={(e) => {
                        touchStartX.current = e.touches[0]?.clientX ?? null;
                      }}
                      onTouchEnd={(e) => {
                        if (touchStartX.current === null || data.isLocked) return;
                        const deltaX = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
                        touchStartX.current = null;
                        if (deltaX > 70) void updateStatus(item, 'done');
                        else if (deltaX < -70) void updateStatus(item, 'skipped');
                      }}
                      className={`group rounded-2xl border bg-card p-3.5 transition-colors ${
                        isSelected ? 'border-primary/60 ring-1 ring-primary/20' : 'border-border'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span
                            className="hidden sm:inline-flex text-muted-foreground/60 mt-1 cursor-grab"
                            title="Drag to reorder"
                          >
                            <GripVertical className="h-4 w-4" aria-hidden="true" />
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium ${
                                  item.effectiveStatus === 'done'
                                    ? 'line-through text-muted-foreground'
                                    : ''
                                }`}
                              >
                                {item.task.title}
                              </span>
                              <Badge variant={statusMeta.badgeVariant}>
                                {statusMeta.label}
                                {item.effectiveStatus === 'partial'
                                  ? ` (${item.effectiveCompletionPercent}%)`
                                  : ''}
                              </Badge>
                              <Badge variant="outline">{item.task.priority}</Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                              <span>{GOAL_CATEGORY_LABELS[item.task.category]}</span>
                              <span>{formatDurationMinutes(item.task.estimatedMinutes)}</span>
                              {item.task.scheduledTime && <span>@{item.task.scheduledTime}</span>}
                              {item.task.recurrenceRule && (
                                <span className="inline-flex items-center gap-1">
                                  <Repeat className="h-3 w-3" aria-hidden="true" />
                                  {describeRecurrenceRule(item.task.recurrenceRule)}
                                </span>
                              )}
                              {item.task.reminderOffsetMinutes !== null &&
                                item.task.reminderOffsetMinutes !== undefined && (
                                  <span className="inline-flex items-center gap-1">
                                    <Bell className="h-3 w-3" aria-hidden="true" />
                                    {item.task.reminderOffsetMinutes}m before
                                  </span>
                                )}
                              {item.goalTitle && (
                                <span className="text-primary font-medium">
                                  Goal: {item.goalTitle} (+{item.task.contributionValue})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 5 Status Quick Actions + Reorder/Edit */}
                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            size="sm"
                            variant={item.effectiveStatus === 'done' ? 'default' : 'outline'}
                            disabled={data.isLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              void updateStatus(item, 'done');
                            }}
                            title="Done (1)"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Done</span>
                          </Button>
                          <Button
                            size="sm"
                            variant={item.effectiveStatus === 'partial' ? 'secondary' : 'outline'}
                            disabled={data.isLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPartialTarget(item);
                              setPartialPercent(item.effectiveCompletionPercent || 50);
                            }}
                            title="Partial (2)"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Partial</span>
                          </Button>
                          <Button
                            size="sm"
                            variant={item.effectiveStatus === 'skipped' ? 'secondary' : 'outline'}
                            disabled={data.isLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              void updateStatus(item, 'skipped');
                            }}
                            title="Skip (3)"
                          >
                            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Skip</span>
                          </Button>
                          <Button
                            size="sm"
                            variant={item.effectiveStatus === 'missed' ? 'destructive' : 'outline'}
                            disabled={data.isLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              void updateStatus(item, 'missed');
                            }}
                            title="Missed (4)"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Miss</span>
                          </Button>

                          {data.stats.exceedsWorkloadLimit && item.effectiveStatus === 'pending' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Move to tomorrow"
                              aria-label="Move to tomorrow"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRescheduleTomorrow(item);
                              }}
                            >
                              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          )}

                          <Button
                            size="icon"
                            variant="ghost"
                            title="Start focus timer for this task"
                            aria-label="Start focus timer"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerStartFocus({
                                taskId: item.task.id,
                                taskTitle: item.task.title,
                              });
                            }}
                          >
                            <Play className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Move up"
                            onClick={(e) => {
                              e.stopPropagation();
                              void moveTaskOrder(item.task.id, -1);
                            }}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Move down"
                            onClick={(e) => {
                              e.stopPropagation();
                              void moveTaskOrder(item.task.id, 1);
                            }}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Edit task"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditDialog(item);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Delete task"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteTask(item);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Audit Log Panel */}
      {showAudits && data.audits.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Task Log Edit History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-64 overflow-y-auto">
            {data.audits.map((a) => (
              <div key={a.id} className="text-xs rounded-lg border border-border p-2.5">
                <div className="flex justify-between font-medium">
                  <span>{a.reason ?? 'Status edit'}</span>
                  <span className="text-muted-foreground">
                    {new Date(a.changedAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-muted-foreground mt-1">
                  {String(a.previousState.status)} ({String(a.previousState.completionPercent ?? 0)}%) →{' '}
                  {String(a.newState.status)} ({String(a.newState.completionPercent ?? 0)}%)
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Partial Completion Slider Dialog */}
      <Dialog
        open={Boolean(partialTarget)}
        onClose={() => setPartialTarget(null)}
        title={`Partial progress: ${partialTarget?.task.title ?? ''}`}
        description="Set how much of this task you completed today. Linked goal progress scales proportionally."
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex justify-between text-sm font-medium">
              <span>Completion percentage</span>
              <span className="tabular-nums text-primary">{partialPercent}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={95}
              step={5}
              value={partialPercent}
              onChange={(e) => setPartialPercent(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPartialTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (partialTarget) {
                  void updateStatus(partialTarget, 'partial', partialPercent);
                  setPartialTarget(null);
                }
              }}
            >
              Save Partial ({partialPercent}%)
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Full Create/Edit Task Dialog */}
      <Dialog
        open={taskDialogOpen}
        onClose={() => setTaskDialogOpen(false)}
        title={editingTask ? 'Edit Task' : 'New Task'}
      >
        <form onSubmit={handleSaveFullTask} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="tf-title" className="text-sm font-medium">
              Title *
            </label>
            <Input
              id="tf-title"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tf-cat" className="text-sm font-medium">
                Category
              </label>
              <Select
                id="tf-cat"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as GoalCategory)}
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GOAL_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tf-prio" className="text-sm font-medium">
                Priority
              </label>
              <Select
                id="tf-prio"
                value={formPriority}
                onChange={(e) => setFormPriority(e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tf-goal" className="text-sm font-medium">
                Linked Yearly Goal
              </label>
              <Select
                id="tf-goal"
                value={formGoalId}
                onChange={(e) => {
                  setFormGoalId(e.target.value);
                  setFormMilestoneId('');
                }}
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
              <label htmlFor="tf-milestone" className="text-sm font-medium">
                Linked Milestone
              </label>
              <Select
                id="tf-milestone"
                value={formMilestoneId}
                onChange={(e) => setFormMilestoneId(e.target.value)}
                disabled={!selectedGoalForForm || selectedGoalForForm.milestones.length === 0}
              >
                <option value="">None</option>
                {selectedGoalForForm?.milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tf-est" className="text-sm font-medium">
                Est. mins
              </label>
              <Input
                id="tf-est"
                type="number"
                min={1}
                max={720}
                value={formEstMinutes}
                onChange={(e) => setFormEstMinutes(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tf-contrib" className="text-sm font-medium">
                Goal units
              </label>
              <Input
                id="tf-contrib"
                type="number"
                step="0.5"
                min={0.1}
                value={formContribution}
                onChange={(e) => setFormContribution(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tf-time" className="text-sm font-medium">
                Time
              </label>
              <Input
                id="tf-time"
                type="time"
                value={formTime}
                onChange={(e) => setFormTime(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tf-date" className="text-sm font-medium">
                Scheduled date
              </label>
              <Input
                id="tf-date"
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tf-rec" className="text-sm font-medium">
                Recurrence
              </label>
              <Select
                id="tf-rec"
                value={formRecurrencePreset}
                onChange={(e) =>
                  setFormRecurrencePreset(
                    e.target.value as
                      | 'none'
                      | 'daily'
                      | 'weekdays'
                      | 'weekly'
                      | 'monthly'
                      | 'custom',
                  )
                }
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays (Mon–Fri)</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom RRULE</option>
              </Select>
            </div>
          </div>

          {formRecurrencePreset === 'custom' && (
            <div className="space-y-1.5">
              <label htmlFor="tf-rrule" className="text-sm font-medium">
                Custom RRULE
              </label>
              <Input
                id="tf-rrule"
                value={formCustomRrule}
                onChange={(e) => setFormCustomRrule(e.target.value)}
                placeholder="e.g., FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH"
              />
            </div>
          )}

          {formTime && (
            <div className="space-y-1.5">
              <label htmlFor="tf-rem" className="text-sm font-medium">
                Reminder before task
              </label>
              <Select
                id="tf-rem"
                value={formReminderOffset}
                onChange={(e) => setFormReminderOffset(e.target.value)}
              >
                <option value="">No reminder</option>
                <option value="0">At scheduled time</option>
                <option value="15">15 minutes before</option>
                <option value="30">30 minutes before</option>
                <option value="60">1 hour before</option>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="tf-notes" className="text-sm font-medium">
              Notes
            </label>
            <Textarea
              id="tf-notes"
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTaskDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingTask}>
              {savingTask ? 'Saving...' : 'Save Task'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Recurring Scope Prompt */}
      <Dialog
        open={Boolean(recurringActionPrompt)}
        onClose={() => setRecurringActionPrompt(null)}
        title={
          recurringActionPrompt?.kind === 'delete'
            ? 'Delete recurring task'
            : 'Update recurring task'
        }
        description={`"${recurringActionPrompt?.item.task.title}" repeats on a schedule.`}
      >
        <div className="flex flex-col gap-2 pt-2">
          <Button
            onClick={() => {
              if (!recurringActionPrompt) return;
              if (recurringActionPrompt.kind === 'save' && recurringActionPrompt.payload) {
                void submitTaskUpdate(
                  recurringActionPrompt.item,
                  recurringActionPrompt.payload,
                  'single',
                );
              } else {
                void executeDeleteTask(recurringActionPrompt.item, 'single');
              }
            }}
          >
            This occurrence only ({recurringActionPrompt?.item.occurrenceDate})
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (!recurringActionPrompt) return;
              if (recurringActionPrompt.kind === 'save' && recurringActionPrompt.payload) {
                void submitTaskUpdate(
                  recurringActionPrompt.item,
                  recurringActionPrompt.payload,
                  'future',
                );
              } else {
                void executeDeleteTask(recurringActionPrompt.item, 'future');
              }
            }}
          >
            This and future occurrences
          </Button>
          {recurringActionPrompt?.kind === 'delete' && (
            <Button
              variant="destructive"
              onClick={() => void executeDeleteTask(recurringActionPrompt.item, 'all')}
            >
              Delete entire series
            </Button>
          )}
        </div>
      </Dialog>
    </div>
  );
}
