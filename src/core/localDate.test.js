process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { toLocalDate, addDays, daysBetween, weekday, weekStart } from './localDate.js';

describe('toLocalDate', () => {
  // 02:00 IST on 8 Dec is still 7 Dec in UTC: the old script's bug.
  const twoAmIst = new Date('2026-12-07T20:30:00Z');

  it('uses the local calendar date, not UTC', () => {
    expect(toLocalDate(twoAmIst)).toBe('2026-12-08');
  });

  it('counts time before day.starts_at as the previous day', () => {
    expect(toLocalDate(twoAmIst, '04:00')).toBe('2026-12-07');
    expect(toLocalDate(new Date('2026-12-07T22:30:00Z'), '04:00')).toBe('2026-12-08'); // 04:00 IST
  });

  it('rejects a bad starts_at', () => {
    expect(() => toLocalDate(twoAmIst, '4am')).toThrow(/starts_at/);
  });
});

describe('date arithmetic on YYYY-MM-DD', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('counts whole days between dates', () => {
    expect(daysBetween('2026-12-01', '2026-12-08')).toBe(7);
    expect(daysBetween('2026-12-08', '2026-12-01')).toBe(-7);
  });

  it('rejects malformed dates', () => {
    expect(() => addDays('2026-13-01', 1)).toThrow(/date/);
    expect(() => daysBetween('', '2026-12-01')).toThrow(/date/);
  });

  it('names the weekday', () => {
    expect(weekday('2026-12-07')).toBe('Mon');
    expect(weekday('2026-12-13')).toBe('Sun');
  });

  it('finds the week start from the date itself, so skipped weeks cannot drift', () => {
    expect(weekStart('2026-12-09', 'Mon')).toBe('2026-12-07');
    expect(weekStart('2026-12-07', 'Mon')).toBe('2026-12-07');
    expect(weekStart('2026-12-13', 'Mon')).toBe('2026-12-07');
    expect(weekStart('2026-12-13', 'Sun')).toBe('2026-12-13');
  });
});
