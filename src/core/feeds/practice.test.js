process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { dailyRun } from '../dailyRun.js';
import { completeTask } from '../complete.js';
import { revisionMethod } from '../rules/rules.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from '../testing/fixtures.js';

const at = (date) => new Date(`${date}T03:30:00Z`);
const base = 'day:\n  starts_at: "00:00"\n';
const tasksOf = async (store) => (await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.source, t.show_from, t.notes]);

describe('revisionMethod', () => {
  it('reads the method, falling back to spaced when only days are given', () => {
    const r = rulesFrom(`${base}feeds:\n  a.csv: { revise_after_days: [1, 3] }\n  b.csv: { revision: mix, mix_every_days: 2 }\n  c.csv: { revision: pattern }\n  d.csv: { revision: spaced, revise_after_days: [] }\n`);
    expect(['a.csv', 'b.csv', 'c.csv', 'd.csv', 'e.csv'].map((f) => revisionMethod(r, f))).toEqual(['spaced', 'mix', 'pattern', 'off', 'off']);
  });

  it('checks the new settings', async () => {
    const { parseRules } = await import('../rules/rules.js');
    expect(parseRules('feeds:\n  a.csv: { revision: weekly, mix_every_days: 0 }\n').errors.map((e) => e.message)).toEqual([
      'feeds.a.csv.revision: must be one of off, spaced, mix, pattern',
      'feeds.a.csv.mix_every_days: must be a whole number 1 or more',
    ]);
  });
});

describe('random mix (interleaving)', () => {
  const rules = rulesFrom(`${base}feeds:\n  code.csv: { per_day: 0, revision: mix, mix_every_days: 2 }\n`);
  const files = { 'feeds/code.csv': 'title,done\nTwo sum,2026-12-01\nLRU cache,2026-12-02\nSkipped one,skipped\nNot done,\n' };

  it('brings back one random finished item every N days, never skipped or unfinished ones', async () => {
    const store = await storeWith(files);
    const random = seqRandom();
    await dailyRun(store, rules, at('2026-12-08'), random);
    const first = await tasksOf(store);
    expect(first).toHaveLength(1);
    expect(first[0][0]).toMatch(/^Re-solve: (Two sum|LRU cache)$/);
    expect(first[0][1]).toBe('practice');

    await completeTask(store, rules, (await rowsOf(store, 'tasks.csv'))[0].id, at('2026-12-08'), random);
    await dailyRun(store, rules, at('2026-12-09'), random);
    expect(await tasksOf(store)).toEqual([]); // only 1 day since the last one
    await dailyRun(store, rules, at('2026-12-10'), random);
    expect(await tasksOf(store)).toHaveLength(1);
  });

  it('does nothing until something is finished', async () => {
    const store = await storeWith({ 'feeds/code.csv': 'title,done\nA,\n' });
    await dailyRun(store, rules, at('2026-12-08'), seqRandom());
    expect(await tasksOf(store)).toEqual([]);
  });

  it('does not stack a second one while one is open', async () => {
    const store = await storeWith(files);
    await dailyRun(store, rules, at('2026-12-08'), seqRandom());
    await dailyRun(store, rules, at('2026-12-12'), seqRandom());
    expect(await tasksOf(store)).toHaveLength(1);
  });
});

describe('pattern practice', () => {
  const rules = rulesFrom(`${base}feeds:\n  dsa.csv: { per_day: 0, revision: pattern, pattern_after_days: 7 }\n  dsa.md: { per_day: 0, revision: pattern, pattern_after_days: 3 }\n`);

  it('schedules one re-solve per finished pattern, N days after its last item, with a note link', async () => {
    const store = await storeWith({
      'feeds/dsa.csv': 'title,pattern,done\nMax sum subarray,Sliding Window,2026-12-01\nLongest substring,Sliding Window,2026-12-04\nKth largest,Heap,2026-12-02\nMerge k lists,Heap,\n',
    });
    await dailyRun(store, rules, at('2026-12-08'), seqRandom());
    const tasks = await tasksOf(store);
    expect(tasks).toHaveLength(1);
    expect(tasks[0][0]).toMatch(/^Re-solve \(Sliding Window\): (Max sum subarray|Longest substring)$/);
    expect(tasks[0].slice(1)).toEqual(['practice', '2026-12-11', '[[Sliding Window]]']);
  });

  it('never schedules the same pattern twice', async () => {
    const store = await storeWith({ 'feeds/dsa.csv': 'title,pattern,done\nA,Heap,2026-11-01\n' });
    const random = seqRandom();
    await dailyRun(store, rules, at('2026-12-08'), random);
    const [task] = await rowsOf(store, 'tasks.csv');
    expect(task.show_from).toBe(''); // the 7 days have already passed
    await completeTask(store, rules, task.id, at('2026-12-08'), random);
    await dailyRun(store, rules, at('2026-12-20'), random);
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
  });

  it('takes patterns from Markdown headings', async () => {
    const store = await storeWith({ 'feeds/dsa.md': '# DSA\n## Two Pointers\n- [x] Pair sum\n## Graphs\n- [x] Islands\n- [ ] Course schedule\n' });
    await dailyRun(store, rules, at('2026-12-08'), seqRandom());
    expect((await tasksOf(store)).map((t) => t[0])).toEqual(['Re-solve (Two Pointers): Pair sum']);
  });
});

describe('spaced revision follows the method', () => {
  it('adds no spaced revision for mix or pattern lists', async () => {
    const rules = rulesFrom(`${base}feeds:\n  code.csv: { revision: mix, revise_after_days: [1, 3] }\n`);
    const store = await storeWith({ 'feeds/code.csv': 'title\nA\nB\n' });
    const random = seqRandom();
    await dailyRun(store, rules, at('2026-12-08'), random);
    await completeTask(store, rules, (await rowsOf(store, 'tasks.csv'))[0].id, at('2026-12-08'), random);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.source)).toEqual(['feed']);
  });
});
