import { describe, expect, it } from 'vitest';
import {
  addExdateToRule,
  capRuleBeforeDate,
  expandRecurrenceDates,
  getNextRecurrenceDate,
  matchesRecurrenceDate,
} from '@/lib/engine/recurrence';

describe('recurrence engine', () => {
  it('expands weekdays rule skipping Saturday and Sunday', () => {
    // 2026-12-14 is Mon, 2026-12-20 is Sun
    const dates = expandRecurrenceDates(
      'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      '2026-12-14',
      '2026-12-14',
      '2026-12-21',
    );
    expect(dates).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-21',
    ]);
  });

  it('supports single occurrence exclusion (EXDATE) without corrupting the series', () => {
    const updatedRule = addExdateToRule('FREQ=DAILY', '2026-12-18');
    expect(matchesRecurrenceDate(updatedRule, '2026-12-16', '2026-12-17')).toBe(true);
    expect(matchesRecurrenceDate(updatedRule, '2026-12-16', '2026-12-18')).toBe(false);
    expect(matchesRecurrenceDate(updatedRule, '2026-12-16', '2026-12-19')).toBe(true);
  });

  it('caps a series before split date for "this and future" edits', () => {
    const capped = capRuleBeforeDate('FREQ=DAILY', '2026-12-20');
    expect(matchesRecurrenceDate(capped, '2026-12-16', '2026-12-19')).toBe(true);
    expect(matchesRecurrenceDate(capped, '2026-12-16', '2026-12-20')).toBe(false);
  });

  it('handles monthly recurrence on end-of-month dates (31st -> Feb 28/29)', () => {
    expect(matchesRecurrenceDate('FREQ=MONTHLY', '2024-01-31', '2024-02-29')).toBe(true);
    expect(matchesRecurrenceDate('FREQ=MONTHLY', '2026-01-31', '2026-02-28')).toBe(true);
    expect(getNextRecurrenceDate('FREQ=MONTHLY', '2026-01-31', '2026-01-31')).toBe('2026-02-28');
  });
});
