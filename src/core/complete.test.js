process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { dailyRun } from './dailyRun.js';
import { completeTask } from './complete.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from './testing/fixtures.js';

const NOW = new Date('2026-12-08T03:30:00Z'); // Tue 8 Dec, 09:00 IST
const at = (date) => new Date(`${date}T03:30:00Z`);
const rules = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  default: { revise_after_days: [1, 3, 7, 21] }\n');

async function setup(files, r = rules) {
  const store = await storeWith(files);
  const random = seqRandom();
  await dailyRun(store, r, NOW, random);
  const find = async (pred) => (await rowsOf(store, 'tasks.csv')).find(pred);
  const done = (id, now = NOW) => completeTask(store, r, id, now, random);
  return { store, find, done };
}

describe('completeTask: feeds and revision', () => {
  it('records the date in the feed, moves the task to done.csv and pulls the next item at once', async () => {
    const { store, find, done } = await setup({ 'feeds/study.csv': 'id,title,done\n1,"Trees, graphs",\n2,Tries,\n' });
    const task = await find((t) => t.ref === 'study.csv#1');
    await done(task.id);

    expect(await store.readText('feeds/study.csv')).toBe('id,title,done\n1,"Trees, graphs",2026-12-08\n2,Tries,\n');
    expect(await rowsOf(store, 'done.csv')).toEqual([
      { id: task.id, title: 'Trees, graphs', source: 'feed', ref: 'study.csv#1', created: '2026-12-08', done: '2026-12-08', outcome: 'done' },
    ]);
    const open = await rowsOf(store, 'tasks.csv');
    expect(open.map((t) => [t.title, t.source, t.show_from])).toEqual([
      ['Tries', 'feed', ''],
      ['Revise: Trees, graphs', 'revise', '2026-12-09'],
    ]);
    expect(open[1]).toMatchObject({ ref: 'study.csv#1@1', size: 'small' });
  });

  it('ticks the line in a Markdown feed', async () => {
    const { store, find, done } = await setup({ 'feeds/java.md': '- [ ] Generics\n- [ ] Records\n' });
    await done((await find((t) => t.title === 'Generics')).id);
    expect(await store.readText('feeds/java.md')).toBe('- [x] Generics\n- [ ] Records\n');
  });

  it('schedules each revision from when the last one was done, then stops', async () => {
    const { find, done } = await setup({ 'feeds/s.csv': 'title\nHeaps\n' });
    await done((await find((t) => t.ref === 's.csv#Heaps')).id);

    // Revision 1 due 9 Dec, done late on 10 Dec → revision 2 due 10 + (3 - 1) = 12 Dec.
    await done((await find((t) => t.ref === 's.csv#Heaps@1')).id, at('2026-12-10'));
    expect(await find((t) => t.ref === 's.csv#Heaps@2')).toMatchObject({ show_from: '2026-12-12' });

    await done((await find((t) => t.ref === 's.csv#Heaps@2')).id, at('2026-12-12'));
    await done((await find((t) => t.ref === 's.csv#Heaps@3')).id, at('2026-12-16'));
    expect(await find((t) => t.ref === 's.csv#Heaps@4')).toMatchObject({ show_from: '2026-12-30' });
    await done((await find((t) => t.ref === 's.csv#Heaps@4')).id, at('2026-12-30'));
    expect(await find((t) => t.source === 'revise')).toBeUndefined();
  });

  it('adds no revision when the feed has revise_after_days: []', async () => {
    const r = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  s.csv: { revise_after_days: [] }\n');
    const { find, done } = await setup({ 'feeds/s.csv': 'title\nA\n' }, r);
    await done((await find((t) => t.title === 'A')).id);
    expect(await find((t) => t.source === 'revise')).toBeUndefined();
  });

  it('does not pull the next item on a day the feed is off', async () => {
    const r = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  s.csv: { days: [Tue, Sat] }\n');
    const { find, done } = await setup({ 'feeds/s.csv': 'title\nA\nB\n' }, r);
    await done((await find((t) => t.title === 'A')).id, at('2026-12-09')); // Wed
    expect(await find((t) => t.title === 'B')).toBeUndefined();
  });

  it('still completes the task if the item was removed from the feed meanwhile', async () => {
    const { store, find, done } = await setup({ 'feeds/s.csv': 'title\nA\nB\n' });
    const task = await find((t) => t.title === 'A');
    await store.writeText('feeds/s.csv', 'title\nB\n');
    await done(task.id);
    expect((await rowsOf(store, 'done.csv')).map((d) => d.title)).toEqual(['A']);
    expect(await store.readText('feeds/s.csv')).toBe('title\nB\n');
  });
});

describe('completeTask: recurring, reminders, manual', () => {
  it('sets last_done on a recurring row so it is not added again the same day', async () => {
    const { store, find, done } = await setup({ 'recurring.csv': 'title,every,last_done\nWater plants,1,\n' });
    await done((await find((t) => t.title === 'Water plants')).id);
    expect(await rowsOf(store, 'recurring.csv')).toEqual([{ title: 'Water plants', every: '1', last_done: '2026-12-08' }]);
    await dailyRun(store, rules, NOW, seqRandom());
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
  });

  it('marks a reminder done so it never comes back', async () => {
    const { store, find, done } = await setup({ 'reminders.csv': 'title,on\nPay fee,2026-12-01\n' });
    await done((await find((t) => t.title === 'Pay fee')).id);
    expect((await rowsOf(store, 'reminders.csv'))[0].done).toBe('2026-12-08');
    await dailyRun(store, rules, at('2026-12-09'), seqRandom());
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
  });

  it('just moves a manual task to done.csv', async () => {
    const { store, done } = await setup({ 'tasks.csv': 'id,title,status,source\nt-aaaaaaaa,Call bank,todo,manual\n' });
    await done('t-aaaaaaaa');
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
    expect((await rowsOf(store, 'done.csv'))[0]).toMatchObject({ id: 't-aaaaaaaa', title: 'Call bank', outcome: 'done' });
  });

  it('refuses an unknown task id', async () => {
    const { done } = await setup({});
    await expect(done('t-missing0')).rejects.toThrow(/t-missing0/);
  });
});
