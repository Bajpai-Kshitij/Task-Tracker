process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { weeklyReview } from './review.js';
import { logFocus, readFocus, focusSummary, FOCUS_FILE } from './focus.js';
import { storeWith, rulesFrom, rowsOf } from './testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const NOW = new Date('2026-12-14T03:30:00Z'); // Mon 14 Dec, 09:00 IST
const TODAY = '2026-12-14';

describe('focus log', () => {
  it('appends minutes for a task and sums them by task', async () => {
    const store = await storeWith({});
    await logFocus(store, rules, { id: 't-aaaaaaaa', title: 'Write, edit' }, 25, NOW);
    await logFocus(store, rules, { id: 't-aaaaaaaa', title: 'Write, edit' }, 10.4, NOW);
    await logFocus(store, rules, { id: 't-bbbbbbbb', title: 'Read' }, 0.2, NOW);
    expect(await rowsOf(store, FOCUS_FILE)).toEqual([
      { date: TODAY, task: 't-aaaaaaaa', title: 'Write, edit', minutes: '25' },
      { date: TODAY, task: 't-aaaaaaaa', title: 'Write, edit', minutes: '10' },
      { date: TODAY, task: 't-bbbbbbbb', title: 'Read', minutes: '1' },
    ]);
    expect(focusSummary(await readFocus(store), TODAY, TODAY)).toEqual({
      minutes: 36, byTask: [{ title: 'Write, edit', minutes: 35 }, { title: 'Read', minutes: 1 }],
    });
  });

  it('refuses zero or negative minutes', async () => {
    const store = await storeWith({});
    await expect(logFocus(store, rules, { id: 't-a', title: 'x' }, 0, NOW)).rejects.toThrow(/minutes/);
  });
});

describe('weeklyReview', () => {
  it('summarises last week: tasks, quadrants, postpones, feeds, habits, reasons and focus', async () => {
    const store = await storeWith({
      'done.csv': [
        'id,title,source,ref,created,done,outcome',
        't-1,A,manual,,2026-12-01,2026-12-07,done',
        't-2,B,feed,s.csv#B,2026-12-01,2026-12-13,done',
        't-3,C,manual,,2026-12-01,2026-12-09,dropped',
        't-4,D,recurring,recurring.csv#D,2026-12-01,2026-12-10,missed',
        't-5,E,manual,,2026-12-01,2026-12-06,done',
      ].join('\n'),
      'tasks.csv': [
        'id,title,status,important,urgent,due,postponed',
        't-6,Q1 task,todo,true,true,,0',
        't-7,Q2 task,todo,true,,,4',
        't-8,Q4 task,todo,false,,,2',
        't-9,Paused,paused,false,,,9',
      ].join('\n'),
      'feeds/s.csv': 'title,done\nA,2026-12-01\nB,2026-12-13\nC,\nD,skipped\n',
      'feeds/java.md': '- [x] one\n- [ ] two\n',
      'habits/habits.csv': 'id,name,days,created,archived\nh-1,Exercise,,2026-11-01,\n',
      'habits/log.csv': 'date,habit,status,reason\n2026-12-07,h-1,done,\n2026-12-08,h-1,na,Travelling\n2026-12-09,h-1,missed,Scrolling\n',
      'focus.csv': 'date,task,title,minutes\n2026-12-08,t-6,Q1 task,25\n2026-12-14,t-6,Q1 task,25\n',
    });
    const review = await weeklyReview(store, rules, NOW);
    expect(review.week).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(review.tasks).toEqual({ done: 2, dropped: 1, missed: 1 });
    expect(review.open).toEqual({ 1: 1, 2: 1, 3: 0, 4: 1, paused: 1 });
    expect(review.mostPostponed).toEqual([{ title: 'Q2 task', postponed: 4 }, { title: 'Q4 task', postponed: 2 }]);
    expect(review.feeds).toEqual([
      { file: 'java.md', done: 1, total: 2 },
      { file: 's.csv', done: 3, total: 4 },
    ]);
    expect(review.habits).toEqual([{ name: 'Exercise', scheduled: 7, done: 1, na: 1, missed: 5, pct: 17 }]);
    expect(review.reasons).toEqual([
      { reason: 'Scrolling', status: 'missed', count: 1 },
      { reason: 'Travelling', status: 'na', count: 1 },
    ]);
    expect(review.focus).toEqual({ minutes: 25, byTask: [{ title: 'Q1 task', minutes: 25 }] });
  });

  it('works on an empty profile', async () => {
    const review = await weeklyReview(await storeWith({}), rules, NOW);
    expect(review.tasks).toEqual({ done: 0, dropped: 0, missed: 0 });
    expect(review.feeds).toEqual([]);
    expect(review.habits).toEqual([]);
  });
});

describe('weeklyReview: this week', () => {
  it('can show the week so far', async () => {
    const store = await storeWith({ 'done.csv': 'id,title,source,ref,created,done,outcome\nt-1,A,manual,,,2026-12-14,done\nt-2,B,manual,,,2026-12-13,done\n' });
    const review = await weeklyReview(store, rules, NOW, 'this');
    expect(review.week).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(review.tasks.done).toBe(1);
  });
});
