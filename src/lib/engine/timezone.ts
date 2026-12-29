import { addDays, endOfWeek, format, parseISO, startOfWeek } from 'date-fns';
import { TZDate } from '@date-fns/tz';
import type { WeekStart } from '@/types/domain';

export function parseHHmm(hhmm: string): { hours: number; minutes: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    return { hours: 0, minutes: 0 };
  }
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  return { hours, minutes };
}

/**
 * Returns the calendar YYYY-MM-DD in the given IANA timezone for a UTC Date.
 */
export function getCalendarDateInTimezone(utcDate: Date, timezone: string): string {
  const zoned = new TZDate(utcDate, timezone);
  return format(zoned, 'yyyy-MM-dd');
}

/**
 * Returns the logical planner date (YYYY-MM-DD) in the user's timezone,
 * treating times before `dayStartsAt` (e.g. 02:00 AM when dayStartsAt is 05:00)
 * as belonging to the previous planner day.
 */
export function getPlannerDateInTimezone(
  utcDate: Date,
  timezone: string,
  dayStartsAt = '00:00',
): string {
  const zoned = new TZDate(utcDate, timezone);
  const { hours: startHour, minutes: startMin } = parseHHmm(dayStartsAt);
  const currentMinutes = zoned.getHours() * 60 + zoned.getMinutes();
  const cutoffMinutes = startHour * 60 + startMin;

  if (currentMinutes < cutoffMinutes) {
    return format(addDays(zoned, -1), 'yyyy-MM-dd');
  }
  return format(zoned, 'yyyy-MM-dd');
}

/**
 * Pure calendar date addition on YYYY-MM-DD strings without local system TZ drift.
 */
export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcMidnight = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = utcMidnight.getUTCFullYear();
  const mm = String(utcMidnight.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utcMidnight.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Computes inclusive week start & end YYYY-MM-DD strings in the user's timezone,
 * respecting Monday or Sunday as the start of week.
 */
export function getWeekBounds(
  dateStr: string,
  weekStartsOn: WeekStart,
): { start: string; end: string } {
  const parsed = parseISO(`${dateStr}T12:00:00Z`);
  const weekStartsOnIndex = weekStartsOn === 'sunday' ? 0 : 1;
  const start = startOfWeek(parsed, { weekStartsOn: weekStartsOnIndex });
  const end = endOfWeek(parsed, { weekStartsOn: weekStartsOnIndex });
  return {
    start: format(start, 'yyyy-MM-dd'),
    end: format(end, 'yyyy-MM-dd'),
  };
}

/**
 * Returns the exact UTC Date corresponding to a local YYYY-MM-DD + HH:mm in `timezone`.
 */
export function getZonedInstantUtc(
  dateStr: string,
  hhmm: string,
  timezone: string,
): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const { hours, minutes } = parseHHmm(hhmm);
  const zoned = new TZDate(year, month - 1, day, hours, minutes, 0, 0, timezone);
  return new Date(zoned.getTime());
}

/**
 * Determines whether a past planner day is locked because its grace period has expired.
 * Grace period begins at the end of `dateStr` (i.e., 00:00 of the following day in `timezone`)
 * and expires `gracePeriodHours` later.
 */
export function isDayLocked(
  dateStr: string,
  nowUtc: Date,
  timezone: string,
  gracePeriodHours: number,
  dayStartsAt = '00:00',
): boolean {
  const todayStr = getPlannerDateInTimezone(nowUtc, timezone, dayStartsAt);
  if (dateStr >= todayStr) {
    return false;
  }
  const nextDayStr = addDaysToDateString(dateStr, 1);
  const dayEndedUtc = getZonedInstantUtc(nextDayStr, '00:00', timezone);
  const lockAtUtc = new Date(dayEndedUtc.getTime() + gracePeriodHours * 60 * 60 * 1000);
  return nowUtc.getTime() >= lockAtUtc.getTime();
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function diffDaysDateStrings(startDateStr: string, endDateStr: string): number {
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
}
