import { describe, expect, it } from 'vitest';
import {
  addDaysToDateString,
  getCalendarDateInTimezone,
  getDaysInYear,
  getPlannerDateInTimezone,
  getWeekBounds,
  getZonedInstantUtc,
  isDayLocked,
  isLeapYear,
} from '@/lib/engine/timezone';

describe('timezone engine (IST & boundaries)', () => {
  it('handles UTC to Asia/Kolkata midnight boundary accurately', () => {
    // 18:29 UTC is 23:59 IST same day
    const beforeIstMidnight = new Date('2026-12-16T18:29:59Z');
    expect(getCalendarDateInTimezone(beforeIstMidnight, 'Asia/Kolkata')).toBe('2026-12-16');

    // 18:30 UTC is 00:00 IST next day
    const atIstMidnight = new Date('2026-12-16T18:30:00Z');
    expect(getCalendarDateInTimezone(atIstMidnight, 'Asia/Kolkata')).toBe('2026-12-17');
  });

  it('respects configurable dayStartsAt cutoff for late-night planning', () => {
    // 20:30 UTC on Dec 16 = 02:00 AM IST on Dec 17
    const twoAmIst = new Date('2026-12-16T20:30:00Z');
    expect(getCalendarDateInTimezone(twoAmIst, 'Asia/Kolkata')).toBe('2026-12-17');
    expect(getPlannerDateInTimezone(twoAmIst, 'Asia/Kolkata', '05:00')).toBe('2026-12-16');

    // 23:31 UTC on Dec 16 = 05:01 AM IST on Dec 17
    const fiveOhOneAmIst = new Date('2026-12-16T23:31:00Z');
    expect(getPlannerDateInTimezone(fiveOhOneAmIst, 'Asia/Kolkata', '05:00')).toBe('2026-12-17');
  });

  it('computes week bounds for Monday and Sunday starts', () => {
    // 2026-12-16 is a Wednesday
    expect(getWeekBounds('2026-12-16', 'monday')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    });
    expect(getWeekBounds('2026-12-16', 'sunday')).toEqual({
      start: '2026-12-13',
      end: '2026-12-19',
    });

    // 2026-12-20 is a Sunday
    expect(getWeekBounds('2026-12-20', 'monday')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    });
    expect(getWeekBounds('2026-12-20', 'sunday')).toEqual({
      start: '2026-12-20',
      end: '2026-12-26',
    });
  });

  it('locks past days strictly after the configured grace period in user timezone', () => {
    // Current local time: Dec 16, 2026 10:00 IST (04:30 UTC)
    const nowUtc = getZonedInstantUtc('2026-12-16', '10:00', 'Asia/Kolkata');

    // Today & yesterday & 2 days ago with 48h grace period:
    // Dec 15 ended at Dec 16 00:00 IST -> locks Dec 18 00:00 IST (NOT locked)
    expect(isDayLocked('2026-12-16', nowUtc, 'Asia/Kolkata', 48)).toBe(false);
    expect(isDayLocked('2026-12-15', nowUtc, 'Asia/Kolkata', 48)).toBe(false);

    // Dec 14 ended at Dec 15 00:00 IST -> locks Dec 17 00:00 IST (NOT locked yet)
    expect(isDayLocked('2026-12-14', nowUtc, 'Asia/Kolkata', 48)).toBe(false);

    // Dec 13 ended at Dec 14 00:00 IST -> locked Dec 16 00:00 IST (LOCKED)
    expect(isDayLocked('2026-12-13', nowUtc, 'Asia/Kolkata', 48)).toBe(true);
  });

  it('handles leap years and pure date string arithmetic accurately', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(getDaysInYear(2024)).toBe(366);
    expect(getDaysInYear(2026)).toBe(365);
    expect(addDaysToDateString('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysToDateString('2026-02-28', 1)).toBe('2026-03-01');
  });
});
