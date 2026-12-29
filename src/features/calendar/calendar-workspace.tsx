'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {
  Bell,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Plus,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { addDaysToDateString } from '@/lib/engine/timezone';
import type { CalendarRangeData, DayHeatmapColor } from '@/lib/services/calendar-service';
import type { GoalWithProgress } from '@/lib/services/goal-service';
import type { TaskWithLog } from '@/lib/services/task-service';
import {
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABELS,
  PRIORITIES,
  type Priority,
  type WeekStart,
} from '@/types/domain';

type CalendarView = 'month' | 'week' | 'day';

interface CalendarWorkspaceProps {
  initialData: CalendarRangeData;
  activeGoals: GoalWithProgress[];
  weekStartsOn: WeekStart;
}

const HEATMAP_STYLES: Record<DayHeatmapColor, string> = {
  green: 'border-emerald-500/40 bg-emerald-500/10',
  yellow: 'border-amber-500/40 bg-amber-500/10',
  red: 'border-rose-500/40 bg-rose-500/10',
  grey: 'border-border bg-card',
};

const HOURS = Array.from({ length: 18 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`);

export function CalendarWorkspace({
  initialData,
  activeGoals,
  weekStartsOn,
}: CalendarWorkspaceProps) {
  const router = useRouter();
  const [view, setView] = useState<CalendarView>('month');
  const [cursorDate, setCursorDate] = useState(initialData.todayDate);
  const [selectedDate, setSelectedDate] = useState(initialData.todayDate);
  const [data, setData] = useState<CalendarRangeData>(initialData);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [goalFilter, setGoalFilter] = useState<string>('all');

  // Drag reschedule state
  const [draggedItem, setDraggedItem] = useState<TaskWithLog | null>(null);
  const [scopePrompt, setScopePrompt] = useState<{
    item: TaskWithLog;
    targetDate: string;
    targetTime?: string | null;
  } | null>(null);

  // Add Task / Reminder modal
  const [addOpen, setAddOpen] = useState(false);
  const [addKind, setAddKind] = useState<'task' | 'reminder'>('task');
  const [addDate, setAddDate] = useState(initialData.todayDate);
  const [addTime, setAddTime] = useState('09:00');
  const [addTitle, setAddTitle] = useState('');
  const [addPriority, setAddPriority] = useState<Priority>('medium');
  const [addGoalId, setAddGoalId] = useState('');
  const [addChannel, setAddChannel] = useState<'both' | 'push' | 'email'>('both');
  const [submitting, setSubmitting] = useState(false);

  const weekStartsIndex = weekStartsOn === 'sunday' ? 0 : 1;

  const visibleRange = useMemo(() => {
    const anchor = parseISO(`${cursorDate}T12:00:00Z`);
    if (view === 'month') {
      const mStart = startOfMonth(anchor);
      const mEnd = endOfMonth(anchor);
      const gridStart = startOfWeek(mStart, { weekStartsOn: weekStartsIndex });
      const gridEnd = endOfWeek(mEnd, { weekStartsOn: weekStartsIndex });
      return {
        start: format(gridStart, 'yyyy-MM-dd'),
        end: format(gridEnd, 'yyyy-MM-dd'),
        days: eachDayOfInterval({ start: gridStart, end: gridEnd }).map((d) =>
          format(d, 'yyyy-MM-dd'),
        ),
        monthIndex: mStart.getUTCMonth(),
      };
    }
    if (view === 'week') {
      const wStart = startOfWeek(anchor, { weekStartsOn: weekStartsIndex });
      const wEnd = endOfWeek(anchor, { weekStartsOn: weekStartsIndex });
      return {
        start: format(wStart, 'yyyy-MM-dd'),
        end: format(wEnd, 'yyyy-MM-dd'),
        days: eachDayOfInterval({ start: wStart, end: wEnd }).map((d) =>
          format(d, 'yyyy-MM-dd'),
        ),
        monthIndex: anchor.getUTCMonth(),
      };
    }
    return {
      start: cursorDate,
      end: cursorDate,
      days: [cursorDate],
      monthIndex: anchor.getUTCMonth(),
    };
  }, [cursorDate, view, weekStartsIndex]);

  const fetchRange = useCallback(
    async (start: string, end: string, cat = categoryFilter, goal = goalFilter) => {
      const params = new URLSearchParams({ start, end });
      if (cat !== 'all') params.set('category', cat);
      if (goal !== 'all') params.set('goalId', goal);
      const res = await fetch(`/api/calendar?${params.toString()}`);
      if (res.ok) {
        const next: CalendarRangeData = await res.json();
        setData(next);
      }
    },
    [categoryFilter, goalFilter],
  );

  async function changeCursor(nextCursor: string, nextView = view) {
    setCursorDate(nextCursor);
    setSelectedDate(nextCursor);
    const anchor = parseISO(`${nextCursor}T12:00:00Z`);
    let start = nextCursor;
    let end = nextCursor;
    if (nextView === 'month') {
      start = format(startOfWeek(startOfMonth(anchor), { weekStartsOn: weekStartsIndex }), 'yyyy-MM-dd');
      end = format(endOfWeek(endOfMonth(anchor), { weekStartsOn: weekStartsIndex }), 'yyyy-MM-dd');
    } else if (nextView === 'week') {
      start = format(startOfWeek(anchor, { weekStartsOn: weekStartsIndex }), 'yyyy-MM-dd');
      end = format(endOfWeek(anchor, { weekStartsOn: weekStartsIndex }), 'yyyy-MM-dd');
    }
    await fetchRange(start, end);
  }

  function stepPeriod(dir: -1 | 1) {
    const anchor = parseISO(`${cursorDate}T12:00:00Z`);
    if (view === 'month') {
      const moved = dir === 1 ? addMonths(anchor, 1) : subMonths(anchor, 1);
      void changeCursor(format(moved, 'yyyy-MM-dd'));
    } else if (view === 'week') {
      void changeCursor(addDaysToDateString(cursorDate, dir * 7));
    } else {
      void changeCursor(addDaysToDateString(cursorDate, dir));
    }
  }

  async function applyReschedule(
    item: TaskWithLog,
    targetDate: string,
    targetTime?: string | null,
    scope?: 'single' | 'future',
  ) {
    const res = await fetch(`/api/tasks/${item.task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scheduledDate: targetDate,
        ...(targetTime !== undefined && { scheduledTime: targetTime }),
        ...(item.task.recurrenceRule && {
          occurrenceDate: item.occurrenceDate,
          scope: scope ?? 'single',
        }),
      }),
    });
    if (!res.ok) {
      toast.error('Could not reschedule task');
      return;
    }
    toast.success(`Rescheduled "${item.task.title}" to ${targetDate}`);
    await fetchRange(visibleRange.start, visibleRange.end);
    router.refresh();
  }

  function handleDropTask(targetDate: string, targetTime?: string | null) {
    if (!draggedItem) return;
    const item = draggedItem;
    setDraggedItem(null);

    if (item.task.recurrenceRule) {
      setScopePrompt({ item, targetDate, targetTime });
      return;
    }
    void applyReschedule(item, targetDate, targetTime);
  }

  function openAddSlot(dateStr: string, timeStr = '') {
    setAddDate(dateStr);
    setAddTime(timeStr);
    setAddTitle('');
    setAddOpen(true);
  }

  async function handleCreateEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!addTitle.trim()) return;
    setSubmitting(true);
    try {
      if (addKind === 'task') {
        const goal = activeGoals.find((g) => g.goal.id === addGoalId);
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: addTitle.trim(),
            priority: addPriority,
            category: goal?.goal.category ?? 'personal',
            goalId: addGoalId || null,
            scheduledDate: addDate,
            scheduledTime: addTime || null,
            estimatedMinutes: 30,
            contributionValue: 1,
          }),
        });
        if (!res.ok) {
          toast.error('Could not create task');
          return;
        }
        toast.success(`Task scheduled for ${addDate}`);
      } else {
        const res = await fetch('/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: addTitle.trim(),
            date: addDate,
            time: addTime || '09:00',
            channel: addChannel,
          }),
        });
        if (!res.ok) {
          toast.error('Could not create reminder');
          return;
        }
        toast.success(`Reminder set for ${addDate}`);
      }
      setAddOpen(false);
      await fetchRange(visibleRange.start, visibleRange.end);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskWithLog[]>();
    for (const t of data.tasks) {
      const list = map.get(t.occurrenceDate) ?? [];
      list.push(t);
      map.set(t.occurrenceDate, list);
    }
    return map;
  }, [data.tasks]);

  const remindersByDate = useMemo(() => {
    const map = new Map<string, CalendarRangeData['reminders']>();
    for (const r of data.reminders) {
      const list = map.get(r.date) ?? [];
      list.push(r);
      map.set(r.date, list);
    }
    return map;
  }, [data.reminders]);

  const selectedDayTasks = tasksByDate.get(selectedDate) ?? [];
  const selectedDayReminders = remindersByDate.get(selectedDate) ?? [];
  const selectedSummary = data.daySummaries[selectedDate];

  const weekdayHeaders =
    weekStartsOn === 'sunday'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <CalendarIcon className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Calendar</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Completion heatmap, scheduled tasks, reminders, habits, and drag-to-reschedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            {(['month', 'week', 'day'] as CalendarView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  setView(v);
                  void changeCursor(cursorDate, v);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize cursor-pointer ${
                  view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <Button onClick={() => openAddSlot(selectedDate)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add to {selectedDate}</span>
          </Button>
        </div>
      </div>

      {/* Controls & Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Previous period" onClick={() => stepPeriod(-1)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="text-sm font-semibold min-w-36 text-center">
              {view === 'month'
                ? format(parseISO(`${cursorDate}T12:00:00Z`), 'MMMM yyyy')
                : view === 'week'
                  ? `${visibleRange.start} → ${visibleRange.end}`
                  : cursorDate}
            </span>
            <Button variant="outline" size="icon" aria-label="Next period" onClick={() => stepPeriod(1)}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void changeCursor(initialData.todayDate)}
            >
              Today
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter calendar by category"
              value={categoryFilter}
              onChange={(e) => {
                const next = e.target.value;
                setCategoryFilter(next);
                void fetchRange(visibleRange.start, visibleRange.end, next, goalFilter);
              }}
              className="w-40"
            >
              <option value="all">All categories</option>
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {GOAL_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter calendar by goal"
              value={goalFilter}
              onChange={(e) => {
                const next = e.target.value;
                setGoalFilter(next);
                void fetchRange(visibleRange.start, visibleRange.end, categoryFilter, next);
              }}
              className="w-48"
            >
              <option value="all">All goals</option>
              {activeGoals.map(({ goal }) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Main Calendar Area */}
        <div className="lg:col-span-3 space-y-3">
          {view === 'month' && (
            <Card className="p-3 overflow-x-auto">
              <div className="grid grid-cols-7 gap-1.5 mb-2 min-w-[600px]">
                {weekdayHeaders.map((day) => (
                  <div
                    key={day}
                    className="text-center text-xs font-semibold text-muted-foreground py-1"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5 min-w-[600px]">
                {visibleRange.days.map((dateStr) => {
                  const summary = data.daySummaries[dateStr];
                  const dayTasks = tasksByDate.get(dateStr) ?? [];
                  const dayReminders = remindersByDate.get(dateStr) ?? [];
                  const parsed = parseISO(`${dateStr}T12:00:00Z`);
                  const inMonth = parsed.getUTCMonth() === visibleRange.monthIndex;
                  const isSelected = dateStr === selectedDate;
                  const isToday = dateStr === initialData.todayDate;
                  const heatStyle = summary
                    ? HEATMAP_STYLES[summary.heatmapColor]
                    : HEATMAP_STYLES.grey;

                  return (
                    <div
                      key={dateStr}
                      onClick={() => setSelectedDate(dateStr)}
                      onDoubleClick={() => openAddSlot(dateStr)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropTask(dateStr)}
                      className={`min-h-24 rounded-xl border p-2 transition-colors cursor-pointer flex flex-col justify-between ${heatStyle} ${
                        !inMonth ? 'opacity-45' : ''
                      } ${isSelected ? 'ring-2 ring-primary' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            isToday
                              ? 'rounded-full bg-primary text-primary-foreground px-1.5 py-0.5'
                              : ''
                          }`}
                        >
                          {parsed.getUTCDate()}
                        </span>
                        <div className="flex items-center gap-1">
                          {summary?.habitsDoneCount ? (
                            <span title={`${summary.habitsDoneCount} habits done`}>
                              <Flame className="h-3 w-3 text-amber-500" aria-hidden="true" />
                            </span>
                          ) : null}
                          {summary?.hasJournalEntry ? (
                            <span title="Journal entry">
                              <BookOpen className="h-3 w-3 text-primary" aria-hidden="true" />
                            </span>
                          ) : null}
                          {dayReminders.length > 0 && (
                            <span title={`${dayReminders.length} reminder(s)`}>
                              <Bell className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1 mt-1">
                        {dayTasks.slice(0, 2).map((item) => (
                          <div
                            key={`${item.task.id}:${dateStr}`}
                            draggable
                            onDragStart={() => setDraggedItem(item)}
                            className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium bg-background/80 border border-border/60 ${
                              item.effectiveStatus === 'done' ? 'line-through text-muted-foreground' : ''
                            }`}
                          >
                            {item.task.title}
                          </div>
                        ))}
                        {dayTasks.length > 2 && (
                          <p className="text-[10px] text-muted-foreground px-1">
                            +{dayTasks.length - 2} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {view === 'week' && (
            <Card className="p-3 overflow-x-auto">
              <div className="grid grid-cols-7 gap-2 min-w-[680px]">
                {visibleRange.days.map((dateStr) => {
                  const dayTasks = tasksByDate.get(dateStr) ?? [];
                  const dayReminders = remindersByDate.get(dateStr) ?? [];
                  const isToday = dateStr === initialData.todayDate;

                  return (
                    <div
                      key={dateStr}
                      onClick={() => setSelectedDate(dateStr)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropTask(dateStr)}
                      className={`min-h-80 rounded-xl border border-border p-2.5 space-y-2 ${
                        dateStr === selectedDate ? 'ring-2 ring-primary' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-border pb-1.5">
                        <span
                          className={`text-xs font-semibold ${isToday ? 'text-primary' : ''}`}
                        >
                          {format(parseISO(`${dateStr}T12:00:00Z`), 'EEE d')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAddSlot(dateStr);
                          }}
                          aria-label={`Add item on ${dateStr}`}
                          className="rounded p-1 hover:bg-muted text-muted-foreground cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {dayTasks.map((item) => (
                          <div
                            key={`${item.task.id}:${dateStr}`}
                            draggable
                            onDragStart={() => setDraggedItem(item)}
                            className="rounded-lg border border-border bg-muted/40 p-1.5 text-xs space-y-0.5 cursor-grab"
                          >
                            <p className="font-medium truncate">{item.task.title}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {item.task.scheduledTime ?? 'Anytime'} · {item.effectiveStatus}
                            </p>
                          </div>
                        ))}
                        {dayReminders.map((r) => (
                          <div
                            key={r.id}
                            className="rounded-lg border border-primary/30 bg-accent/40 p-1.5 text-xs"
                          >
                            <p className="font-medium truncate">{r.title}</p>
                            <p className="text-[10px] text-muted-foreground">{r.time}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {view === 'day' && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Day Schedule — {cursorDate}</h2>
                <Button size="sm" variant="outline" onClick={() => openAddSlot(cursorDate, '09:00')}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add slot</span>
                </Button>
              </div>
              <div className="divide-y divide-border rounded-xl border border-border">
                {HOURS.map((hour) => {
                  const hourPrefix = hour.slice(0, 2);
                  const slotTasks = (tasksByDate.get(cursorDate) ?? []).filter((t) =>
                    t.task.scheduledTime?.startsWith(hourPrefix),
                  );
                  const slotReminders = (remindersByDate.get(cursorDate) ?? []).filter((r) =>
                    r.time.startsWith(hourPrefix),
                  );
                  return (
                    <div
                      key={hour}
                      onClick={() => openAddSlot(cursorDate, hour)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropTask(cursorDate, hour)}
                      className="flex items-start gap-3 p-2.5 min-h-12 hover:bg-muted/30 cursor-pointer"
                    >
                      <span className="w-14 text-xs font-mono text-muted-foreground shrink-0 pt-0.5">
                        {hour}
                      </span>
                      <div className="flex-1 flex flex-wrap gap-2">
                        {slotTasks.map((item) => (
                          <div
                            key={item.task.id}
                            draggable
                            onDragStart={() => setDraggedItem(item)}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium"
                          >
                            {item.task.title} ({item.effectiveStatus})
                          </div>
                        ))}
                        {slotReminders.map((r) => (
                          <Badge key={r.id} variant="default">
                            <Bell className="h-3 w-3" aria-hidden="true" />
                            <span>{r.title}</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        {/* Right-Hand Day Details Panel */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base flex items-center justify-between">
              <span>{selectedDate}</span>
              {selectedSummary && (
                <Badge
                  variant={
                    selectedSummary.heatmapColor === 'green'
                      ? 'success'
                      : selectedSummary.heatmapColor === 'red'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {selectedSummary.completionPercent}%
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tasks ({selectedDayTasks.length})
                </h3>
                <button
                  type="button"
                  onClick={() => openAddSlot(selectedDate)}
                  className="text-xs text-primary hover:underline cursor-pointer"
                >
                  + Add
                </button>
              </div>
              {selectedDayTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No tasks on this day.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedDayTasks.map((item) => (
                    <li
                      key={`${item.task.id}:${selectedDate}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border p-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate flex items-center gap-1">
                          {item.task.recurrenceRule && (
                            <Repeat className="h-3 w-3 text-primary shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{item.task.title}</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.task.scheduledTime ?? 'Anytime'} · {item.effectiveStatus}
                        </p>
                      </div>
                      {item.effectiveStatus === 'done' && (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Reminders ({selectedDayReminders.length})
              </h3>
              {selectedDayReminders.length === 0 ? (
                <p className="text-xs text-muted-foreground">No reminders scheduled.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedDayReminders.map((r) => (
                    <li
                      key={r.id}
                      className="rounded-lg border border-border p-2 text-xs flex items-center justify-between"
                    >
                      <span className="font-medium truncate">{r.title}</span>
                      <span className="text-muted-foreground tabular-nums">{r.time}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add Task or Reminder Modal */}
      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`Schedule for ${addDate}`}
      >
        <form onSubmit={handleCreateEntry} className="space-y-4">
          <div className="inline-flex rounded-xl border border-border p-1">
            <button
              type="button"
              onClick={() => setAddKind('task')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                addKind === 'task' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              Task
            </button>
            <button
              type="button"
              onClick={() => setAddKind('reminder')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                addKind === 'reminder'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground'
              }`}
            >
              Reminder
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cal-add-title" className="text-sm font-medium">
              Title *
            </label>
            <Input
              id="cal-add-title"
              required
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              placeholder={addKind === 'task' ? 'Task title' : 'Reminder title'}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cal-add-date" className="text-sm font-medium">
                Date
              </label>
              <Input
                id="cal-add-date"
                type="date"
                value={addDate}
                onChange={(e) => setAddDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cal-add-time" className="text-sm font-medium">
                Time
              </label>
              <Input
                id="cal-add-time"
                type="time"
                value={addTime}
                onChange={(e) => setAddTime(e.target.value)}
              />
            </div>
          </div>

          {addKind === 'task' ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="cal-add-prio" className="text-sm font-medium">
                  Priority
                </label>
                <Select
                  id="cal-add-prio"
                  value={addPriority}
                  onChange={(e) => setAddPriority(e.target.value as Priority)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="cal-add-goal" className="text-sm font-medium">
                  Linked Goal
                </label>
                <Select
                  id="cal-add-goal"
                  value={addGoalId}
                  onChange={(e) => setAddGoalId(e.target.value)}
                >
                  <option value="">None</option>
                  {activeGoals.map(({ goal }) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="cal-add-channel" className="text-sm font-medium">
                Channel
              </label>
              <Select
                id="cal-add-channel"
                value={addChannel}
                onChange={(e) => setAddChannel(e.target.value as 'both' | 'push' | 'email')}
              >
                <option value="both">Push & Email</option>
                <option value="push">Web Push only</option>
                <option value="email">Email only</option>
              </Select>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Recurring Reschedule Scope Dialog */}
      <Dialog
        open={Boolean(scopePrompt)}
        onClose={() => setScopePrompt(null)}
        title="Reschedule recurring task"
        description={`"${scopePrompt?.item.task.title}" repeats. Apply this reschedule to:`}
      >
        <div className="flex flex-col gap-2 pt-2">
          <Button
            onClick={() => {
              if (scopePrompt) {
                void applyReschedule(
                  scopePrompt.item,
                  scopePrompt.targetDate,
                  scopePrompt.targetTime,
                  'single',
                );
                setScopePrompt(null);
              }
            }}
          >
            This occurrence only ({scopePrompt?.item.occurrenceDate})
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (scopePrompt) {
                void applyReschedule(
                  scopePrompt.item,
                  scopePrompt.targetDate,
                  scopePrompt.targetTime,
                  'future',
                );
                setScopePrompt(null);
              }
            }}
          >
            This and future occurrences
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
