process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { addHabit, archiveHabit, updateHabit, activeHabits, markHabit, markHabits, readLog, HABITS_FILE, LOG_FILE } from './habits.js';
import { weekGrid, score, streak, weeklyHistory, reasonsBreakdown, unmarked } from './stats.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from '../testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const NOW = new Date('2026-12-10T03:30:00Z'); // Thu 10 Dec, 09:00 IST
const TODAY = '2026-12-10';

async function setup(habits = [{ name: 'Exercise' }], createdNow = new Date('2026-11-01T03:30:00Z')) {
  const store = await storeWith({});
  const random = seqRandom();
  const made = [];
  for (const h of habits) made.push(await addHabit(store, rules, h, createdNow, random));
  const mark = (h, date, mk) => markHabit(store, rules, h.id, date, mk, NOW);
  return { store, made, mark };
}

describe('habits list', () => {
  it('adds habits with their days and creation date', async () => {
    const { store, made } = await setup([{ name: 'Exercise' }, { name: ' Gym ', days: ['Mon', 'Wed', 'Fri'] }]);
    expect(await store.readText(HABITS_FILE)).toBe(
      `id,name,days,created,archived\n${made[0].id},Exercise,,2026-11-01,\n${made[1].id},Gym,Mon Wed Fri,2026-11-01,\n`,
    );
  });

  it('rejects an empty or duplicate name and unknown days', async () => {
    const { store } = await setup();
    await expect(addHabit(store, rules, { name: '' }, NOW)).rejects.toThrow(/name/);
    await expect(addHabit(store, rules, { name: 'exercise' }, NOW)).rejects.toThrow(/already/);
    await expect(addHabit(store, rules, { name: 'Read', days: ['Funday'] }, NOW)).rejects.toThrow(/Funday/);
  });

  it('renames, changes days and archives', async () => {
    const { store, made } = await setup([{ name: 'Exercise' }, { name: 'Read' }]);
    await updateHabit(store, made[0].id, { name: 'Workout', days: ['Sat', 'Sun'] });
    await archiveHabit(store, made[1].id);
    const active = await activeHabits(store);
    expect(active.map((h) => [h.name, h.days])).toEqual([['Workout', 'Sat Sun']]);
  });
});

describe('markHabit', () => {
  it('marks done, then an excused reason (N/A), then a missed reason, then clears', async () => {
    const { store, made: [h], mark } = await setup();
    await mark(h, '2026-12-09', { status: 'done' });
    expect(await readLog(store)).toEqual([{ date: '2026-12-09', habit: h.id, status: 'done', reason: '' }]);
    await mark(h, '2026-12-09', { reason: 'Travelling' });
    expect(await readLog(store)).toEqual([{ date: '2026-12-09', habit: h.id, status: 'na', reason: 'Travelling' }]);
    await mark(h, '2026-12-09', { reason: 'Scrolling' });
    expect((await readLog(store))[0]).toMatchObject({ status: 'missed', reason: 'Scrolling' });
    await mark(h, '2026-12-09', null);
    expect(await rowsOf(store, LOG_FILE)).toEqual([]);
  });

  it('keeps the log sorted by date', async () => {
    const { store, made: [h], mark } = await setup();
    await mark(h, '2026-12-09', { status: 'done' });
    await mark(h, '2026-12-07', { status: 'done' });
    expect((await readLog(store)).map((r) => r.date)).toEqual(['2026-12-07', '2026-12-09']);
  });

  it('rejects unknown reasons, future dates and unknown habits', async () => {
    const { made: [h], mark, store } = await setup();
    await expect(mark(h, '2026-12-09', { reason: 'Aliens' })).rejects.toThrow(/Aliens.*Travelling/);
    await expect(mark(h, '2026-12-11', { status: 'done' })).rejects.toThrow(/future/);
    await expect(markHabit(store, rules, 'h-nope0000', TODAY, { status: 'done' }, NOW)).rejects.toThrow(/h-nope0000/);
  });
});

describe('scores and streaks', () => {
  it('scores done / (scheduled − N/A); past unmarked days are misses, today is not yet', async () => {
    const { store, made: [h], mark } = await setup();
    await mark(h, '2026-12-07', { status: 'done' });      // Mon
    await mark(h, '2026-12-08', { reason: 'Travelling' }); // Tue: N/A
    // Wed unmarked → missed; Thu (today) unmarked → not counted
    const log = await readLog(store);
    expect(score(h, log, '2026-12-07', '2026-12-13', TODAY)).toEqual({ scheduled: 3, done: 1, na: 1, missed: 1, pct: 50 });
  });

  it('gives no percentage when every day was excused, and ignores days before the habit existed', async () => {
    const { store, made: [h], mark } = await setup([{ name: 'New' }], new Date('2026-12-08T03:30:00Z'));
    await mark(h, '2026-12-08', { reason: 'Travelling' });
    await mark(h, '2026-12-09', { reason: 'Home came up' });
    expect(score(h, await readLog(store), '2026-12-07', '2026-12-13', TODAY)).toEqual({ scheduled: 2, done: 0, na: 2, missed: 0, pct: null });
  });

  it('only counts the habit’s own days', async () => {
    const { store, made: [h], mark } = await setup([{ name: 'Gym', days: ['Mon', 'Wed'] }]);
    await mark(h, '2026-12-07', { status: 'done' });
    expect(score(h, await readLog(store), '2026-12-07', '2026-12-13', TODAY)).toMatchObject({ scheduled: 2, done: 1, missed: 1, pct: 50 });
  });

  it('counts a streak back from today, skipping N/A and rest days', async () => {
    const { store, made: [h, gym], mark } = await setup([{ name: 'Exercise' }, { name: 'Gym', days: ['Mon', 'Wed'] }]);
    await mark(h, '2026-12-06', { status: 'done' });
    await mark(h, '2026-12-07', { status: 'done' });
    await mark(h, '2026-12-08', { reason: 'Unwell or tired' });
    await mark(h, '2026-12-09', { status: 'done' });
    await mark(gym, '2026-12-07', { status: 'done' });
    await mark(gym, '2026-12-09', { status: 'done' });
    const log = await readLog(store);
    expect(streak(h, log, TODAY)).toBe(3); // today not marked yet: still counts from yesterday
    expect(streak(gym, log, TODAY)).toBe(2);
    await mark(h, TODAY, { status: 'done' });
    expect(streak(h, await readLog(store), TODAY)).toBe(4);
  });

  it('breaks the streak at a missed or unmarked past day', async () => {
    const { store, made: [h], mark } = await setup();
    await mark(h, '2026-12-08', { status: 'done' });
    expect(streak(h, await readLog(store), TODAY)).toBe(0); // Wed unmarked
  });
});

describe('week grid, history, reasons and prompts', () => {
  it('builds Mon–Sun cells from the date itself', async () => {
    const { store, made: [h, gym], mark } = await setup([{ name: 'Exercise' }, { name: 'Gym', days: ['Mon'] }]);
    await mark(h, '2026-12-07', { status: 'done' });
    await mark(h, '2026-12-08', { reason: 'Travelling' });
    const grid = weekGrid([h, gym], await readLog(store), TODAY, rules);
    expect(grid.weekStart).toBe('2026-12-07');
    expect(grid.dates).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(grid.rows[0].cells.map((c) => c.status || (c.future ? 'future' : '-'))).toEqual(['done', 'na', '-', '-', 'future', 'future', 'future']);
    expect(grid.rows[1].cells.map((c) => c.scheduled)).toEqual([true, false, false, false, false, false, false]);
    expect(grid.rows[0].score.pct).toBe(50);
  });

  it('gives weekly percentages oldest first, without drifting over skipped weeks', async () => {
    const { store, made: [h], mark } = await setup();
    for (const d of ['2026-11-23', '2026-11-24']) await mark(h, d, { status: 'done' });
    const weeks = weeklyHistory(h, await readLog(store), TODAY, rules, 3);
    expect(weeks.map((w) => [w.weekStart, w.pct])).toEqual([['2026-11-23', 29], ['2026-11-30', 0], ['2026-12-07', 0]]);
  });

  it('counts reasons for skips in a date range', async () => {
    const { store, made: [a, b], mark } = await setup([{ name: 'A' }, { name: 'B' }]);
    await mark(a, '2026-12-07', { reason: 'Scrolling' });
    await mark(b, '2026-12-07', { reason: 'Scrolling' });
    await mark(a, '2026-12-08', { reason: 'Travelling' });
    await mark(a, '2026-11-01', { reason: 'Games' });
    expect(reasonsBreakdown(await readLog(store), '2026-12-01', TODAY)).toEqual([
      { reason: 'Scrolling', status: 'missed', count: 2 },
      { reason: 'Travelling', status: 'na', count: 1 },
    ]);
  });

  it('lists habits due on a day that are not marked', async () => {
    const { store, made: [a, b, gym], mark } = await setup([{ name: 'A' }, { name: 'B' }, { name: 'Gym', days: ['Mon'] }]);
    await mark(a, '2026-12-09', { status: 'done' });
    expect(unmarked([a, b, gym], await readLog(store), '2026-12-09').map((h) => h.name)).toEqual(['B']);
  });
});

describe('hand-written habits', () => {
  it('handle a missing created date', async () => {
    const h = { id: 'h-aaaaaaaa', name: 'X', days: '', created: '' };
    const log = [{ date: '2026-12-09', habit: h.id, status: 'done', reason: '' }];
    expect(streak(h, log, TODAY)).toBe(1);
    expect(streak({ ...h, days: 'Mon' }, [], TODAY)).toBe(0);
  });
});

describe('markHabits (all at once)', () => {
  it('saves several marks in one go and checks them all first', async () => {
    const { store, made: [a, b, c] } = await setup([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
    await markHabits(store, rules, [
      { habitId: a.id, date: '2026-12-09', mark: { status: 'done' } },
      { habitId: b.id, date: '2026-12-09', mark: { reason: 'Scrolling' } },
      { habitId: c.id, date: '2026-12-09', mark: null },
    ], NOW);
    expect((await readLog(store)).map((r) => [r.habit, r.status, r.reason])).toEqual([[a.id, 'done', ''], [b.id, 'missed', 'Scrolling']]);
    await expect(markHabits(store, rules, [
      { habitId: a.id, date: '2026-12-08', mark: { status: 'done' } },
      { habitId: b.id, date: '2026-12-08', mark: { reason: 'Aliens' } },
    ], NOW)).rejects.toThrow(/Aliens/);
    expect((await readLog(store)).length).toBe(2);
  });
});
