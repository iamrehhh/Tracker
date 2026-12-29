import { addDaysToDateString, diffDaysDateStrings, getWeekBounds } from './timezone';

export type RecurrenceFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type WeekdayCode = 'SU' | 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA';

export const WEEKDAY_CODES: WeekdayCode[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export interface ParsedRecurrenceRule {
  freq: RecurrenceFreq;
  interval: number;
  byDay: WeekdayCode[];
  until?: string; // YYYY-MM-DD
  exdates: string[]; // YYYY-MM-DD[]
}

export function parseRecurrenceRule(rule: string | null | undefined): ParsedRecurrenceRule | null {
  if (!rule || !rule.trim()) return null;
  const parts = rule
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);

  let freq: RecurrenceFreq | null = null;
  let interval = 1;
  let byDay: WeekdayCode[] = [];
  let until: string | undefined;
  let exdates: string[] = [];

  for (const part of parts) {
    const [rawKey, rawVal] = part.split('=');
    const key = rawKey?.toUpperCase();
    const val = rawVal?.trim() ?? '';
    if (!val) continue;

    if (key === 'FREQ' && (val === 'DAILY' || val === 'WEEKLY' || val === 'MONTHLY')) {
      freq = val;
    } else if (key === 'INTERVAL') {
      const n = Number(val);
      if (Number.isInteger(n) && n >= 1) interval = n;
    } else if (key === 'BYDAY') {
      byDay = val
        .split(',')
        .map((d) => d.trim().toUpperCase())
        .filter((d): d is WeekdayCode => WEEKDAY_CODES.includes(d as WeekdayCode));
    } else if (key === 'UNTIL' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      until = val;
    } else if (key === 'EXDATE') {
      exdates = val
        .split(',')
        .map((d) => d.trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    }
  }

  if (!freq) return null;
  return { freq, interval, byDay, until, exdates };
}

export function serializeRecurrenceRule(parsed: ParsedRecurrenceRule): string {
  const parts = [`FREQ=${parsed.freq}`];
  if (parsed.interval > 1) parts.push(`INTERVAL=${parsed.interval}`);
  if (parsed.byDay.length > 0) parts.push(`BYDAY=${parsed.byDay.join(',')}`);
  if (parsed.until) parts.push(`UNTIL=${parsed.until}`);
  if (parsed.exdates.length > 0) {
    const unique = Array.from(new Set(parsed.exdates)).sort();
    parts.push(`EXDATE=${unique.join(',')}`);
  }
  return parts.join(';');
}

export function getWeekdayCode(dateStr: string): WeekdayCode {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAY_CODES[utcDay];
}

/**
 * Pure check: does `targetDate` (YYYY-MM-DD) match the series starting at `seriesStartDate`?
 */
export function matchesRecurrenceDate(
  ruleStr: string | null | undefined,
  seriesStartDate: string,
  targetDate: string,
): boolean {
  const rule = parseRecurrenceRule(ruleStr);
  if (!rule) {
    return targetDate === seriesStartDate;
  }

  if (targetDate < seriesStartDate) return false;
  if (rule.until && targetDate > rule.until) return false;
  if (rule.exdates.includes(targetDate)) return false;

  if (rule.freq === 'DAILY') {
    const diff = diffDaysDateStrings(seriesStartDate, targetDate);
    return diff % rule.interval === 0;
  }

  if (rule.freq === 'WEEKLY') {
    const allowedDays =
      rule.byDay.length > 0 ? rule.byDay : [getWeekdayCode(seriesStartDate)];
    const code = getWeekdayCode(targetDate);
    if (!allowedDays.includes(code)) return false;

    const startWeek = getWeekBounds(seriesStartDate, 'monday').start;
    const targetWeek = getWeekBounds(targetDate, 'monday').start;
    const weeksDiff = Math.round(diffDaysDateStrings(startWeek, targetWeek) / 7);
    return weeksDiff >= 0 && weeksDiff % rule.interval === 0;
  }

  // MONTHLY
  const [sy, sm, sd] = seriesStartDate.split('-').map(Number);
  const [ty, tm, td] = targetDate.split('-').map(Number);
  const monthsDiff = (ty - sy) * 12 + (tm - sm);
  if (monthsDiff < 0 || monthsDiff % rule.interval !== 0) return false;

  // Clamp day to last day of target month (e.g., 31st -> 28/29 in Feb)
  const daysInTargetMonth = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const expectedDay = Math.min(sd, daysInTargetMonth);
  return td === expectedDay;
}

/**
 * Expands all matching occurrence dates within [rangeStart, rangeEnd] inclusive.
 */
export function expandRecurrenceDates(
  ruleStr: string | null | undefined,
  seriesStartDate: string,
  rangeStart: string,
  rangeEnd: string,
): string[] {
  if (rangeEnd < rangeStart) return [];
  const effectiveStart = rangeStart > seriesStartDate ? rangeStart : seriesStartDate;
  const totalDays = diffDaysDateStrings(effectiveStart, rangeEnd);
  if (totalDays < 0 || totalDays > 400) return [];

  const dates: string[] = [];
  for (let i = 0; i <= totalDays; i += 1) {
    const candidate = addDaysToDateString(effectiveStart, i);
    if (matchesRecurrenceDate(ruleStr, seriesStartDate, candidate)) {
      dates.push(candidate);
    }
  }
  return dates;
}

/**
 * Adds a single excluded date (EXDATE) to a recurrence rule without mutating other occurrences.
 */
export function addExdateToRule(ruleStr: string, excludeDate: string): string {
  const parsed = parseRecurrenceRule(ruleStr);
  if (!parsed) return ruleStr;
  if (!parsed.exdates.includes(excludeDate)) {
    parsed.exdates.push(excludeDate);
  }
  return serializeRecurrenceRule(parsed);
}

/**
 * Caps a recurrence rule at the day before `splitDate` ("this and future" split).
 */
export function capRuleBeforeDate(ruleStr: string, splitDate: string): string {
  const parsed = parseRecurrenceRule(ruleStr);
  if (!parsed) return ruleStr;
  parsed.until = addDaysToDateString(splitDate, -1);
  return serializeRecurrenceRule(parsed);
}

/**
 * Computes the next date after `currentDate` that matches `ruleStr`.
 */
export function getNextRecurrenceDate(
  ruleStr: string | null | undefined,
  seriesStartDate: string,
  currentDate: string,
): string | null {
  const parsed = parseRecurrenceRule(ruleStr);
  if (!parsed) return null;

  for (let i = 1; i <= 400; i += 1) {
    const candidate = addDaysToDateString(currentDate, i);
    if (matchesRecurrenceDate(ruleStr, seriesStartDate, candidate)) {
      return candidate;
    }
  }
  return null;
}

export function buildPresetRecurrenceRule(
  preset: 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly',
  anchorDate: string,
): string | null {
  switch (preset) {
    case 'none':
      return null;
    case 'daily':
      return 'FREQ=DAILY';
    case 'weekdays':
      return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekly':
      return `FREQ=WEEKLY;BYDAY=${getWeekdayCode(anchorDate)}`;
    case 'monthly':
      return 'FREQ=MONTHLY';
  }
}

export function describeRecurrenceRule(ruleStr: string | null | undefined): string {
  const parsed = parseRecurrenceRule(ruleStr);
  if (!parsed) return 'One-time';
  if (parsed.freq === 'DAILY') {
    return parsed.interval === 1 ? 'Daily' : `Every ${parsed.interval} days`;
  }
  if (parsed.freq === 'WEEKLY') {
    const days = parsed.byDay.join(',');
    if (days === 'MO,TU,WE,TH,FR' && parsed.interval === 1) return 'Weekdays';
    return parsed.interval === 1
      ? `Weekly (${days || 'same day'})`
      : `Every ${parsed.interval}w (${days || 'same day'})`;
  }
  return parsed.interval === 1 ? 'Monthly' : `Every ${parsed.interval} months`;
}
