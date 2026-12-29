import { computeDailyStats } from './daily-stats';
import { getDayOfWeekUtc } from './habit-streaks';
import { getWeekBounds } from './timezone';
import {
  GOAL_CATEGORY_LABELS,
  MISS_REASON_LABELS,
  type GoalCategory,
  type MissReasonTag,
  type TaskStatus,
  type WeekStart,
} from '@/types/domain';

export interface AnalyticsTaskRecord {
  date: string; // YYYY-MM-DD
  category: GoalCategory;
  goalId: string | null;
  goalTitle: string | null;
  status: TaskStatus;
  completionPercent: number;
  estimatedMinutes: number;
  actualMinutes: number;
  scheduledTime: string | null;
  completedHourLocal: number | null;
  missReasonTag: MissReasonTag | null;
}

export interface AnalyticsJournalRecord {
  date: string;
  mood: number | null;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function computeAnalyticsDashboard(params: {
  records: AnalyticsTaskRecord[];
  journalRecords: AnalyticsJournalRecord[];
  weekStartsOn: WeekStart;
}) {
  const { records, journalRecords, weekStartsOn } = params;

  // 1. Daily, Weekly, Monthly trends
  const byDay = new Map<string, AnalyticsTaskRecord[]>();
  const byWeek = new Map<string, AnalyticsTaskRecord[]>();
  const byMonth = new Map<string, AnalyticsTaskRecord[]>();
  const byCategory = new Map<GoalCategory, AnalyticsTaskRecord[]>();
  const byGoal = new Map<string, { title: string; rows: AnalyticsTaskRecord[] }>();
  const byWeekday = new Map<number, AnalyticsTaskRecord[]>();
  const byTimeBucket = new Map<string, AnalyticsTaskRecord[]>([
    ['Morning (05-11)', []],
    ['Afternoon (12-16)', []],
    ['Evening (17-20)', []],
    ['Night (21-04)', []],
  ]);

  const missReasonsMap = new Map<MissReasonTag | 'untagged', number>();

  for (const r of records) {
    const dayArr = byDay.get(r.date) ?? [];
    dayArr.push(r);
    byDay.set(r.date, dayArr);

    const weekKey = getWeekBounds(r.date, weekStartsOn).start;
    const weekArr = byWeek.get(weekKey) ?? [];
    weekArr.push(r);
    byWeek.set(weekKey, weekArr);

    const monthKey = r.date.slice(0, 7);
    const monthArr = byMonth.get(monthKey) ?? [];
    monthArr.push(r);
    byMonth.set(monthKey, monthArr);

    const catArr = byCategory.get(r.category) ?? [];
    catArr.push(r);
    byCategory.set(r.category, catArr);

    if (r.goalId && r.goalTitle) {
      const existing = byGoal.get(r.goalId) ?? { title: r.goalTitle, rows: [] };
      existing.rows.push(r);
      byGoal.set(r.goalId, existing);
    }

    const dow = getDayOfWeekUtc(r.date);
    const dowArr = byWeekday.get(dow) ?? [];
    dowArr.push(r);
    byWeekday.set(dow, dowArr);

    const hour =
      r.completedHourLocal !== null
        ? r.completedHourLocal
        : r.scheduledTime
          ? Number(r.scheduledTime.slice(0, 2))
          : null;
    if (hour !== null && !Number.isNaN(hour)) {
      const bucket =
        hour >= 5 && hour <= 11
          ? 'Morning (05-11)'
          : hour >= 12 && hour <= 16
            ? 'Afternoon (12-16)'
            : hour >= 17 && hour <= 20
              ? 'Evening (17-20)'
              : 'Night (21-04)';
      byTimeBucket.get(bucket)!.push(r);
    }

    if (r.status === 'missed' || r.status === 'partial') {
      const tag = r.missReasonTag ?? 'untagged';
      missReasonsMap.set(tag, (missReasonsMap.get(tag) ?? 0) + 1);
    }
  }

  const summarize = (rows: AnalyticsTaskRecord[]) =>
    computeDailyStats(
      rows.map((x) => ({
        status: x.status,
        completionPercent: x.completionPercent,
        estimatedMinutes: x.estimatedMinutes,
        actualMinutes: x.actualMinutes,
      })),
    );

  const dailyTrend = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, rows]) => {
      const s = summarize(rows);
      return {
        date,
        completionPercent: s.completionPercent,
        plannedMinutes: s.totalEstimatedMinutes,
        actualMinutes: s.totalActualMinutes,
        totalTasks: s.totalTasks,
      };
    });

  const weeklyTrend = Array.from(byWeek.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([weekStart, rows]) => {
      const s = summarize(rows);
      return { weekStart, completionPercent: s.completionPercent, totalTasks: s.totalTasks };
    });

  const monthlyTrend = Array.from(byMonth.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, rows]) => {
      const s = summarize(rows);
      return { month, completionPercent: s.completionPercent, totalTasks: s.totalTasks };
    });

  const categoryBreakdown = Array.from(byCategory.entries()).map(([cat, rows]) => {
    const s = summarize(rows);
    return {
      category: GOAL_CATEGORY_LABELS[cat],
      completionPercent: s.completionPercent,
      missedCount: s.missedCount,
      totalTasks: s.totalTasks,
      plannedMinutes: s.totalEstimatedMinutes,
      actualMinutes: s.totalActualMinutes,
    };
  });

  const goalBreakdown = Array.from(byGoal.entries()).map(([goalId, info]) => {
    const s = summarize(info.rows);
    return {
      goalId,
      goalTitle: info.title,
      completionPercent: s.completionPercent,
      totalTasks: s.totalTasks,
    };
  });

  const weekdayStats = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const rows = byWeekday.get(dow) ?? [];
    const s = summarize(rows);
    return {
      weekday: WEEKDAY_NAMES[dow],
      completionPercent: s.completionPercent,
      totalTasks: s.totalTasks,
    };
  });

  const timeOfDayStats = Array.from(byTimeBucket.entries()).map(([bucket, rows]) => {
    const s = summarize(rows);
    return {
      bucket,
      completionPercent: s.completionPercent,
      doneCount: s.doneCount,
      totalTasks: s.totalTasks,
    };
  });

  const missReasonBreakdown = Array.from(missReasonsMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({
      reason: tag === 'untagged' ? 'Untagged' : MISS_REASON_LABELS[tag],
      count,
    }));

  // Mood vs Productivity Correlation
  const moodByDate = new Map<string, number>();
  for (const j of journalRecords) {
    if (j.mood !== null) moodByDate.set(j.date, j.mood);
  }

  const moodCorrelation = dailyTrend
    .filter((d) => moodByDate.has(d.date))
    .map((d) => ({
      date: d.date,
      mood: moodByDate.get(d.date)!,
      completionPercent: d.completionPercent,
    }));

  const overall = summarize(records);

  return {
    overall,
    dailyTrend,
    weeklyTrend,
    monthlyTrend,
    categoryBreakdown,
    goalBreakdown,
    weekdayStats,
    timeOfDayStats,
    missReasonBreakdown,
    moodCorrelation,
  };
}
