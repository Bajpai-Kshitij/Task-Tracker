process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { planImport, applyImport, MARKER_FILE } from './obsidian.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from '../testing/fixtures.js';

// An invented vault in the old layout.
const VAULT = {
  'DailyTask/Today_Tasks.md': [
    "# Today's Tasks", '', 'Date:: 2026-12-01', 'Day:: Tuesday', '', '---', '', '## Tasks', '',
    '- [ ] Call the bank, about card', '  id:: task-0041', '  source:: manual', '  created:: 2026-11-20', '',
    '- [x] Buy bulbs ✅ 2026-11-30', '  id:: task-0042', '  source:: manual', '  created:: 2026-11-21', '',
    '- [ ] Study item from feed', '  id:: 3', '  source:: study', '  created:: 2026-12-01', '',
  ].join('\n'),
  'DailyTask/Completed_Tasks.csv': [
    'id,name,source,created,completed,',
    'task-0001,"Quoted, title",manual,2026-11-01,2026-11-02,',
    'task-0002,Broken, split, title,manual,2026-11-03,2026-11-04,',
    '7,Heaps,study,2026-11-05,2026-11-06',
  ].join('\n'),
  'DailyTask/Recurring_Tasks.csv': 'id,name,repeatAfterDays,last_completed,end_date\nr1,Water plants,2,2026-11-30,2027-06-30\n',
  'DailyTask/Remember_Tasks.csv': 'id,title,remindDate,completed\n1,Renew licence,2026-12-20,\n2,Odd one,someday,\n',
  'DailyTask/Study_Tasks.csv': 'id,name,completed\n1,Arrays,2026-11-01\n2,Trees,\n3,Graphs,\n',
  'DailyTask/Study_Tasks_old.csv': 'id,name,completed\n1,Old,\n',
  'DailyTask/Implementation_Tasks.csv': 'id,name,"completed "\nimpl-1,Build cache,\n,,\n',
  'DailyTask/Paused or removed.md': 'Fix the bike\n  id:: task-0030\n  source:: manual\n  created:: 2026-10-01\n',
  'Habits/Habit-Log.md': [
    '---', 'week_start: 2026-12-07', '---', '## Current Week', '',
    '| Habit | Mon | Tue | Wed | Thu | Fri | Sat | Sun | N/A |', '|---|---|---|---|---|---|---|---|---|',
    '| Exercise | x | x |  |  |  |  |  | 0 |', '| Read |  | x |  |  |  |  |  | 2 |', '',
    '```dataviewjs', 'code', '```',
  ].join('\n'),
  'Habits/Habit-Stats.md': '# Habit Stats Archive\n\n| Week Start | Habit | Completed | N/A | Total Days | Success % |\n|---|---|---|---|---|---|\n| 2026-11-30 | Exercise | 5 | 0 | 7 | 71% |\n',
  'Listing/To watch.md': '- [ ] Film\n',
  'Remember/Questions.md': '# Q\n',
  'Passwords.md': 'must never be read',
  'Revisions/Java/x.md': 'not imported',
};

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const NOW = new Date('2026-12-14T03:30:00Z');

async function vaultStore(files = VAULT) {
  const store = await storeWith(files);
  const reads = [];
  const spy = { ...store, readText: (p) => { reads.push(p); return store.readText(p); } };
  return { vault: spy, reads };
}

describe('planImport (dry run)', () => {
  it('counts what would be imported and warns about what cannot be', async () => {
    const { vault, reads } = await vaultStore();
    const plan = await planImport(vault, await storeWith({}));
    expect(plan.counts).toEqual({
      tasks: 1, paused: 1, done: 4, recurring: 1, reminders: 2,
      feeds: [{ file: 'Implementation_Tasks.csv', items: 1, done: 0 }, { file: 'Study_Tasks.csv', items: 3, done: 1 }],
      habits: 2, habitMarks: 3, habitWeeks: 1, notes: 2,
    });
    expect(plan.warnings).toEqual([
      'Habit-Log.md: N/A counts (Read: 2) cannot be placed on days; skipped',
      'Remember_Tasks.csv: "Odd one" has no valid date (someday); the daily run will report it',
      'Skipped Study_Tasks_old.csv (old copy)',
      'Today_Tasks.md: 1 task from feeds/recurring/reminders skipped; they come back from their files',
    ]);
    expect(reads.some((p) => /Passwords|Revisions/.test(p))).toBe(false);
  });

  it('refuses when this profile was already imported', async () => {
    const { vault } = await vaultStore();
    await expect(planImport(vault, await storeWith({ [MARKER_FILE]: '{}' }))).rejects.toThrow(/already imported/);
  });

  it('refuses a folder that is not the old vault', async () => {
    const { vault } = await vaultStore({ 'notes.md': 'x' });
    await expect(planImport(vault, await storeWith({}))).rejects.toThrow(/DailyTask/);
  });
});

describe('applyImport', () => {
  it('writes everything into the profile in the new formats', async () => {
    const { vault } = await vaultStore();
    const target = await storeWith({});
    const plan = await planImport(vault, target);
    await applyImport(plan, target, rules, NOW, seqRandom());

    const tasks = await rowsOf(target, 'tasks.csv');
    expect(tasks.map((t) => [t.title, t.status, t.source, t.created, t.notes])).toEqual([
      ['Call the bank, about card', 'todo', 'manual', '2026-11-20', 'Imported task-0041'],
      ['Fix the bike', 'paused', 'manual', '2026-10-01', 'Imported task-0030'],
    ]);
    expect((await rowsOf(target, 'done.csv')).map((d) => [d.title, d.done, d.outcome])).toEqual([
      ['Quoted, title', '2026-11-02', 'done'],
      ['Broken, split, title', '2026-11-04', 'done'],
      ['Heaps', '2026-11-06', 'done'],
      ['Buy bulbs', '2026-11-30', 'done'],
    ]);
    expect(await target.readText('recurring.csv')).toBe('id,title,every,end,last_done\nr1,Water plants,2,2027-06-30,2026-11-30\n');
    expect(await target.readText('reminders.csv')).toBe('id,title,on,done\n1,Renew licence,2026-12-20,\n2,Odd one,someday,\n');
    expect(await target.readText('feeds/Study_Tasks.csv')).toBe('id,title,done\n1,Arrays,2026-11-01\n2,Trees,\n3,Graphs,\n');
    expect(await target.readText('feeds/Implementation_Tasks.csv')).toBe('id,title,done\nimpl-1,Build cache,\n');

    const habits = await rowsOf(target, 'habits/habits.csv');
    expect(habits.map((h) => [h.name, h.created])).toEqual([['Exercise', '2026-11-30'], ['Read', '2026-12-07']]);
    const log = await rowsOf(target, 'habits/log.csv');
    expect(log.map((l) => [l.date, habits.find((h) => h.id === l.habit).name, l.status])).toEqual([
      ['2026-12-07', 'Exercise', 'done'], ['2026-12-08', 'Exercise', 'done'], ['2026-12-08', 'Read', 'done'],
    ]);
    expect(await target.readText('habits/imported_weekly.csv')).toBe(
      'week_start,habit,completed,na,total_days,success_pct\n2026-11-30,Exercise,5,0,7,71\n',
    );
    expect(await target.readText('notes/Listing/To watch.md')).toBe('- [ ] Film\n');
    expect(await target.readText('notes/Remember/Questions.md')).toBe('# Q\n');
    expect(JSON.parse(await target.readText(MARKER_FILE))).toMatchObject({ importedOn: '2026-12-14' });
  });

  it('adds to existing files instead of replacing them', async () => {
    const { vault } = await vaultStore();
    const target = await storeWith({ 'tasks.csv': 'id,title,status\nt-aaaaaaaa,Mine,todo\n', 'notes/Listing/To watch.md': 'mine' });
    await applyImport(await planImport(vault, target), target, rules, NOW, seqRandom());
    expect((await rowsOf(target, 'tasks.csv')).map((t) => t.title)).toEqual(['Mine', 'Call the bank, about card', 'Fix the bike']);
    expect(await target.readText('notes/Listing/To watch.md')).toBe('mine');
    expect(await target.readText('notes/Listing/To watch (2).md')).toBe('- [ ] Film\n');
  });
});

describe('old table quirks', () => {
  it('reads Habit-Stats rows that follow a blank line after the separator', async () => {
    const { vault } = await vaultStore({
      ...VAULT,
      'Habits/Habit-Stats.md': '# Habit Stats Archive\n\n| Week Start | Habit | Completed | N/A | Total Days | Success % |\n|---|---|---|---|---|---|\n\n| 2026-11-23 | Exercise | 4 | 1 | 6 | 67% |\n| 2026-11-30 | Exercise | 5 | 0 | 7 | 71% |\n\n',
    });
    const plan = await planImport(vault, await storeWith({}));
    expect(plan.counts.habitWeeks).toBe(2);
    expect(plan.data.habits.find((h) => h.name === 'Exercise').created).toBe('2026-11-23');
  });
});
