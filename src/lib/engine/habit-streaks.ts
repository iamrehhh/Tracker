import { addDaysToDateString, diffDaysDateStrings, getWeekBounds } from './timezone';
import type { WeekStart } from '@/types/domain';

export type HabitScheduleType = 'daily' | 'weekdays' | 'times_per_week';

export interface HabitScheduleInput {
  id: string;
  scheduleType: HabitScheduleType;
  weekdays: number[] | null; // 0=Sun .. 6=Sat
  targetPerPeriod: number;
  startDate: string; // YYYY-MM-DD
}

export interface HabitStreakResult {
  currentStreak: number;
  longestStreak: number;
  streakUnit: 'days' | 'weeks';
  weeklyConsistencyPercent: number;
  monthlyConsistencyPercent: number;
  totalDone: number;
  isScheduledToday: boolean;
  doneToday: boolean;
}

export function getDayOfWeekUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isHabitScheduledOnDate(habit: HabitScheduleInput, dateStr: string): boolean {
  if (dateStr < habit.startDate) return false;
  if (habit.scheduleType === 'daily') return true;
  if (habit.scheduleType === 'weekdays') {
    const allowed = habit.weekdays ?? [1, 2, 3, 4, 5];
    return allowed.includes(getDayOfWeekUtc(dateStr));
  }
  return true; // times_per_week can be performed any day of the week
}

/**
 * Computes schedule-aware streaks and consistency without ever breaking streaks on unscheduled days.
 */
export function calculateHabitStreaks(params: {
  habit: HabitScheduleInput;
  doneDates: string[]; // YYYY-MM-DD strings where done === true
  todayDate: string;
  weekStartsOn?: WeekStart;
}): HabitStreakResult {
  const { habit, doneDates, todayDate, weekStartsOn = 'monday' } = params;
  const doneSet = new Set(doneDates.filter((d) => d >= habit.startDate && d <= todayDate));

  if (habit.scheduleType === 'times_per_week') {
    const target = Math.max(1, habit.targetPerPeriod || 1);
    const weekCounts = new Map<string, number>();

    for (const d of doneSet) {
      const { start } = getWeekBounds(d, weekStartsOn);
      weekCounts.set(start, (weekCounts.get(start) ?? 0) + 1);
    }

    const startWeek = getWeekBounds(habit.startDate, weekStartsOn).start;
    const currentWeek = getWeekBounds(todayDate, weekStartsOn).start;
    const weeksList: string[] = [];
    let cursor = startWeek;
    while (cursor <= currentWeek) {
      weeksList.push(cursor);
      cursor = addDaysToDateString(cursor, 7);
    }

    let longestStreak = 0;
    let running = 0;
    for (let i = 0; i < weeksList.length; i += 1) {
      const w = weeksList[i];
      const count = weekCounts.get(w) ?? 0;
      if (count >= target) {
        running += 1;
        if (running > longestStreak) longestStreak = running;
      } else if (i < weeksList.length - 1) {
        // Past week missed target; current in-progress week doesn't erase earlier streak yet
        running = 0;
      }
    }

    // Current streak: count backwards from currentWeek (if met) or previous week (if current week still in progress)
    let currentStreak = 0;
    const currentCount = weekCounts.get(currentWeek) ?? 0;
    let idx = weeksList.length - 1;
    if (currentCount < target) {
      idx -= 1;
    }
    while (idx >= 0) {
      const c = weekCounts.get(weeksList[idx]) ?? 0;
      if (c >= target) {
        currentStreak += 1;
        idx -= 1;
      } else {
        break;
      }
    }
    longestStreak = Math.max(longestStreak, currentStreak);

    // Consistency: actual done / expected over current week and last 4 weeks
    const doneThisWeek = weekCounts.get(currentWeek) ?? 0;
    const weeklyConsistencyPercent = Math.min(100, Math.round((doneThisWeek / target) * 100));

    const fourWeeksAgo = addDaysToDateString(todayDate, -27);
    const done30 = Array.from(doneSet).filter((d) => d >= fourWeeksAgo).length;
    const expectedMonth = Math.max(
      1,
      Math.round((Math.min(28, Math.max(1, diffDaysDateStrings(habit.startDate, todayDate) + 1)) / 7) * target),
    );
    const monthlyConsistencyPercent = Math.min(100, Math.round((done30 / expectedMonth) * 100));

    return {
      currentStreak,
      longestStreak,
      streakUnit: 'weeks',
      weeklyConsistencyPercent,
      monthlyConsistencyPercent,
      totalDone: doneSet.size,
      isScheduledToday: true,
      doneToday: doneSet.has(todayDate),
    };
  }

  // Daily or Specific Weekdays
  const spanDays = Math.max(0, diffDaysDateStrings(habit.startDate, todayDate));
  let longestStreak = 0;
  let running = 0;

  for (let i = 0; i <= spanDays; i += 1) {
    const dateStr = addDaysToDateString(habit.startDate, i);
    if (!isHabitScheduledOnDate(habit, dateStr)) {
      // Unscheduled day: preserve running streak untouched!
      continue;
    }
    if (doneSet.has(dateStr)) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else if (dateStr < todayDate) {
      // Missed scheduled past day breaks streak
      running = 0;
    }
  }

  // Current streak walking backwards from today (skipping today if scheduled & not logged yet, and skipping unscheduled days)
  let currentStreak = 0;
  let walk = todayDate;
  if (isHabitScheduledOnDate(habit, todayDate) && !doneSet.has(todayDate)) {
    walk = addDaysToDateString(todayDate, -1);
  }
  while (walk >= habit.startDate) {
    if (!isHabitScheduledOnDate(habit, walk)) {
      walk = addDaysToDateString(walk, -1);
      continue;
    }
    if (doneSet.has(walk)) {
      currentStreak += 1;
      walk = addDaysToDateString(walk, -1);
    } else {
      break;
    }
  }
  longestStreak = Math.max(longestStreak, currentStreak);

  const calcWindowConsistency = (daysBack: number) => {
    const windowStart = addDaysToDateString(todayDate, -(daysBack - 1));
    const effectiveStart = windowStart > habit.startDate ? windowStart : habit.startDate;
    if (effectiveStart > todayDate) return 0;
    const total = diffDaysDateStrings(effectiveStart, todayDate) + 1;
    let scheduled = 0;
    let done = 0;
    for (let i = 0; i < total; i += 1) {
      const d = addDaysToDateString(effectiveStart, i);
      if (isHabitScheduledOnDate(habit, d)) {
        scheduled += 1;
        if (doneSet.has(d)) done += 1;
      }
    }
    if (scheduled === 0) return 100;
    return Math.round((done / scheduled) * 100);
  };

  return {
    currentStreak,
    longestStreak,
    streakUnit: 'days',
    weeklyConsistencyPercent: calcWindowConsistency(7),
    monthlyConsistencyPercent: calcWindowConsistency(30),
    totalDone: doneSet.size,
    isScheduledToday: isHabitScheduledOnDate(habit, todayDate),
    doneToday: doneSet.has(todayDate),
  };
}
