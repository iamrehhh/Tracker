import { addDaysToDateString } from './timezone';

export interface DailyDayOutcome {
  date: string; // YYYY-MM-DD
  doneOrPartialCount: number;
  missedCount: number;
  pendingCount: number;
}

/**
 * Computes the user's consecutive execution streak up to `todayDateStr`.
 * A day qualifies if it had at least 1 done/partial task and 0 missed tasks.
 * If `todayDateStr` still has only pending tasks (no completions and no misses yet),
 * the streak counts continuously backwards from yesterday so today isn't prematurely broken.
 */
export function computeDailyExecutionStreak(
  outcomes: DailyDayOutcome[],
  todayDateStr: string,
): { currentStreak: number; longestStreak: number } {
  const byDate = new Map<string, DailyDayOutcome>();
  for (const row of outcomes) {
    byDate.set(row.date, row);
  }

  const isSuccessful = (d: DailyDayOutcome | undefined) =>
    Boolean(d && d.doneOrPartialCount > 0 && d.missedCount === 0);

  let currentStreak = 0;
  const todayOutcome = byDate.get(todayDateStr);
  let cursor = todayDateStr;

  if (!isSuccessful(todayOutcome)) {
    // Allow today to still be in progress as long as nothing was marked missed today
    if (!todayOutcome || todayOutcome.missedCount === 0) {
      cursor = addDaysToDateString(todayDateStr, -1);
    } else {
      cursor = '';
    }
  }

  if (cursor) {
    for (let i = 0; i < 3660; i += 1) {
      const outcome = byDate.get(cursor);
      if (!isSuccessful(outcome)) {
        break;
      }
      currentStreak += 1;
      cursor = addDaysToDateString(cursor, -1);
    }
  }

  // Compute longest streak across all recorded dates
  const sortedDates = Array.from(byDate.keys()).sort();
  let longestStreak = 0;
  let running = 0;
  let prevSuccessDate: string | null = null;

  for (const date of sortedDates) {
    const outcome = byDate.get(date);
    if (isSuccessful(outcome)) {
      if (prevSuccessDate && addDaysToDateString(prevSuccessDate, 1) === date) {
        running += 1;
      } else {
        running = 1;
      }
      prevSuccessDate = date;
      if (running > longestStreak) {
        longestStreak = running;
      }
    } else if (outcome && outcome.missedCount > 0) {
      running = 0;
      prevSuccessDate = null;
    }
  }

  longestStreak = Math.max(longestStreak, currentStreak);

  return { currentStreak, longestStreak };
}
