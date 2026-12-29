import { and, eq, gte, lte } from 'drizzle-orm';
import { format } from 'date-fns';
import { TZDate } from '@date-fns/tz';
import { getDb, schema } from '@/lib/db';
import { computeDailyStats } from '@/lib/engine/daily-stats';
import { getPlannerDateInTimezone, getZonedInstantUtc } from '@/lib/engine/timezone';
import { getTasksExpandedForRange, type TaskWithLog } from './task-service';
import type { UserProfile } from '@/lib/auth/session';
import type { GoalCategory } from '@/types/domain';

export type DayHeatmapColor = 'green' | 'yellow' | 'red' | 'grey';

export interface CalendarDaySummary {
  date: string;
  completionPercent: number;
  taskCount: number;
  heatmapColor: DayHeatmapColor;
  habitsDoneCount: number;
  hasJournalEntry: boolean;
  journalMood: number | null;
}

export interface CalendarReminderItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD in user TZ
  time: string; // HH:mm in user TZ
  channel: string;
  status: string;
  linkedTaskId: string | null;
}

export interface CalendarRangeData {
  startDate: string;
  endDate: string;
  todayDate: string;
  tasks: TaskWithLog[];
  reminders: CalendarReminderItem[];
  daySummaries: Record<string, CalendarDaySummary>;
}

export async function getCalendarRangeData(
  userId: string,
  startDate: string,
  endDate: string,
  profile: UserProfile,
  filters?: { category?: GoalCategory; goalId?: string },
): Promise<CalendarRangeData> {
  const db = getDb();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);

  const startUtc = getZonedInstantUtc(startDate, '00:00', profile.timezone);
  const endUtc = new Date(getZonedInstantUtc(endDate, '23:59', profile.timezone).getTime() + 59_999);

  const [allTasks, reminderRows, habitLogRows, journalRows] = await Promise.all([
    getTasksExpandedForRange(userId, startDate, endDate),
    db
      .select()
      .from(schema.reminders)
      .where(
        and(
          eq(schema.reminders.userId, userId),
          gte(schema.reminders.remindAt, startUtc),
          lte(schema.reminders.remindAt, endUtc),
        ),
      ),
    db
      .select({
        date: schema.habitLogs.date,
        done: schema.habitLogs.done,
      })
      .from(schema.habitLogs)
      .where(
        and(
          eq(schema.habitLogs.userId, userId),
          gte(schema.habitLogs.date, startDate),
          lte(schema.habitLogs.date, endDate),
        ),
      ),
    db
      .select({
        date: schema.journalEntries.date,
        mood: schema.journalEntries.mood,
      })
      .from(schema.journalEntries)
      .where(
        and(
          eq(schema.journalEntries.userId, userId),
          gte(schema.journalEntries.date, startDate),
          lte(schema.journalEntries.date, endDate),
        ),
      ),
  ]);

  const filteredTasks = allTasks.filter((item) => {
    if (filters?.category && item.task.category !== filters.category) return false;
    if (filters?.goalId && item.task.goalId !== filters.goalId) return false;
    return true;
  });

  const tasksByDate = new Map<string, TaskWithLog[]>();
  for (const t of filteredTasks) {
    const arr = tasksByDate.get(t.occurrenceDate) ?? [];
    arr.push(t);
    tasksByDate.set(t.occurrenceDate, arr);
  }

  const habitsByDate = new Map<string, number>();
  for (const h of habitLogRows) {
    if (h.done) {
      habitsByDate.set(h.date, (habitsByDate.get(h.date) ?? 0) + 1);
    }
  }

  const journalByDate = new Map<string, number | null>();
  for (const j of journalRows) {
    journalByDate.set(j.date, j.mood);
  }

  const daySummaries: Record<string, CalendarDaySummary> = {};
  const allDates = new Set([
    ...tasksByDate.keys(),
    ...habitsByDate.keys(),
    ...journalByDate.keys(),
  ]);

  for (const date of allDates) {
    const dayTasks = tasksByDate.get(date) ?? [];
    const stats = computeDailyStats(
      dayTasks.map((item) => ({
        status: item.effectiveStatus,
        completionPercent: item.effectiveCompletionPercent,
        estimatedMinutes: item.task.estimatedMinutes,
        actualMinutes: item.log?.actualMinutes ?? 0,
      })),
      profile.dailyWorkloadLimitMinutes,
    );

    let heatmapColor: DayHeatmapColor = 'grey';
    if (dayTasks.length > 0) {
      if (stats.completionPercent >= 75) heatmapColor = 'green';
      else if (stats.completionPercent > 0) heatmapColor = 'yellow';
      else if (date < todayDate || stats.missedCount > 0) heatmapColor = 'red';
      else heatmapColor = 'yellow';
    }

    daySummaries[date] = {
      date,
      completionPercent: stats.completionPercent,
      taskCount: dayTasks.length,
      heatmapColor,
      habitsDoneCount: habitsByDate.get(date) ?? 0,
      hasJournalEntry: journalByDate.has(date),
      journalMood: journalByDate.get(date) ?? null,
    };
  }

  const reminders: CalendarReminderItem[] = reminderRows.map((r) => {
    const zoned = new TZDate(r.remindAt, profile.timezone);
    return {
      id: r.id,
      title: r.title,
      date: format(zoned, 'yyyy-MM-dd'),
      time: format(zoned, 'HH:mm'),
      channel: r.channel,
      status: r.status,
      linkedTaskId: r.linkedTaskId,
    };
  });

  return {
    startDate,
    endDate,
    todayDate,
    tasks: filteredTasks,
    reminders,
    daySummaries,
  };
}
