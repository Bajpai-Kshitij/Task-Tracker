process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { readList, saveListRow, deleteListRow, readFeedItems, saveFeedItem, deleteFeedItem, setFeedItemDone, createFeed, readHistory, deleteHistoryRow, itemsFromTable, itemsFromText, itemsFromNotes } from './lists.js';
import { bringToToday } from '../tasks/actions.js';
import { dailyRun } from '../dailyRun.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from '../testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const NOW = new Date('2026-12-08T03:30:00Z');

describe('reminders and recurring lists', () => {
  it('reads rows with their index', async () => {
    const store = await storeWith({ 'reminders.csv': 'title,on\nPay fee,2026-12-20\n' });
    expect(await readList(store, 'reminders')).toEqual([{ index: 0, row: { title: 'Pay fee', on: '2026-12-20', repeat: '', important: '', done: '' } }]);
  });

  it('adds and edits rows, validating them first', async () => {
    const store = await storeWith({});
    await saveListRow(store, rules, 'reminders', null, { title: 'Renew licence', on: '2026-12-20' });
    await saveListRow(store, rules, 'reminders', 0, { title: 'Renew licence', on: '2026-12-21', important: 'false' });
    expect(await store.readText('reminders.csv')).toBe('title,on,repeat,important,done\nRenew licence,2026-12-21,,false,\n');
    await expect(saveListRow(store, rules, 'reminders', null, { title: 'x', on: 'soon' })).rejects.toThrow(/date/);
    await expect(saveListRow(store, rules, 'recurring', null, { title: 'Gym', every: 'often' })).rejects.toThrow(/every/);
    await saveListRow(store, rules, 'recurring', null, { title: 'Gym', days: 'Mon Thu' });
    expect((await rowsOf(store, 'recurring.csv'))[0]).toMatchObject({ title: 'Gym', days: 'Mon Thu' });
  });

  it('renames the open task when a title (its key) changes', async () => {
    const store = await storeWith({ 'recurring.csv': 'title,every\nWater plants,1\n' });
    await dailyRun(store, rules, NOW, seqRandom());
    await saveListRow(store, rules, 'recurring', 0, { title: 'Water the plants', every: '1' });
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.ref])).toEqual([['Water the plants', 'recurring.csv#Water the plants']]);
  });

  it('deletes a row', async () => {
    const store = await storeWith({ 'reminders.csv': 'title,on\nA,2026-12-20\nB,2026-12-21\n' });
    await deleteListRow(store, 'reminders', 0);
    expect((await rowsOf(store, 'reminders.csv')).map((r) => r.title)).toEqual(['B']);
  });
});

describe('feed items', () => {
  const files = { 'feeds/study.csv': 'id,title,done\n1,Arrays,2026-12-01\n2,"Trees, graphs",\n', 'feeds/java.md': '# Java\n- [x] Streams\n- [ ] Records\n' };

  it('reads CSV and Markdown feeds the same way', async () => {
    const store = await storeWith(files);
    expect(await readFeedItems(store, 'study.csv')).toEqual([
      { key: '1', title: 'Arrays', done: '2026-12-01' }, { key: '2', title: 'Trees, graphs', done: '' },
    ]);
    expect(await readFeedItems(store, 'java.md')).toEqual([{ key: 'Streams', title: 'Streams', done: 'x' }, { key: 'Records', title: 'Records', done: '' }]);
  });

  it('adds, edits, ticks and deletes items in both kinds', async () => {
    const store = await storeWith(files);
    await saveFeedItem(store, 'study.csv', null, 'Heaps');
    await saveFeedItem(store, 'study.csv', '2', 'Trees and graphs');
    await setFeedItemDone(store, 'study.csv', '2', '2026-12-08');
    await deleteFeedItem(store, 'study.csv', '1');
    expect(await store.readText('feeds/study.csv')).toBe('id,title,done\n2,Trees and graphs,2026-12-08\n3,Heaps,\n');

    await saveFeedItem(store, 'java.md', null, 'Generics');
    await saveFeedItem(store, 'java.md', 'Records', 'Records & sealed');
    await setFeedItemDone(store, 'java.md', 'Streams', '');
    await deleteFeedItem(store, 'java.md', 'Generics');
    expect(await store.readText('feeds/java.md')).toBe('# Java\n- [ ] Streams\n- [ ] Records & sealed\n');
  });

  it('keeps the open task in step when an item is renamed', async () => {
    const store = await storeWith({ 'feeds/s.csv': 'title\nArrays\n' });
    await dailyRun(store, rules, NOW, seqRandom());
    await saveFeedItem(store, 's.csv', 'Arrays', 'Arrays and strings');
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.ref])).toEqual([['Arrays and strings', 's.csv#Arrays and strings']]);
  });

  it('creates a new feed file', async () => {
    const store = await storeWith({});
    expect(await createFeed(store, 'Coding questions')).toBe('Coding questions.csv');
    expect(await store.readText('feeds/Coding questions.csv')).toBe('id,title,done\n');
    await expect(createFeed(store, 'Coding questions')).rejects.toThrow(/exists/);
  });
});

describe('history and bringing tasks back', () => {
  it('lists finished tasks newest first', async () => {
    const store = await storeWith({ 'done.csv': 'id,title,source,ref,created,done,outcome\nt-1,A,manual,,,2026-12-01,done\nt-2,B,manual,,,2026-12-05,dropped\n' });
    expect((await readHistory(store)).map((d) => [d.title, d.outcome])).toEqual([['B', 'dropped'], ['A', 'done']]);
  });

  it('brings a Later task back to today', async () => {
    const store = await storeWith({ 'tasks.csv': 'id,title,status,show_from\nt-aaaaaaaa,Later one,todo,2026-12-20\n' });
    await bringToToday(store, 't-aaaaaaaa');
    expect((await rowsOf(store, 'tasks.csv'))[0].show_from).toBe('');
  });
});

describe('finished history', () => {
  it('hard-deletes a row, including empty ones', async () => {
    const store = await storeWith({ 'done.csv': 'id,title,source,ref,created,done,outcome\nt-1,A,,,,2026-12-01,done\n,,,,,,\nt-2,B,,,,2026-12-02,done\n' });
    const rows = await readHistory(store);
    await deleteHistoryRow(store, rows.find((r) => r.title === '').i);
    await deleteHistoryRow(store, rows.find((r) => r.title === 'A').i);
    expect((await readHistory(store)).map((r) => r.title)).toEqual(['B']);
  });
});

describe('new lists from files', () => {
  it('takes items from a table: a title/name/task/topic column, else the first column', () => {
    expect(itemsFromTable(['No', 'Topic', 'Completed'], [['1', 'Arrays', '2026-12-01'], ['2', '  ', ''], ['3', 'Trees, graphs', '']])).toEqual([
      { title: 'Arrays', done: '2026-12-01' }, { title: 'Trees, graphs', done: '' },
    ]);
    expect(itemsFromTable(['Question'], [['What is a heap?']])).toEqual([{ title: 'What is a heap?', done: '' }]);
  });

  it('takes items from text: one per line, list markers removed, ticked boxes done', () => {
    expect(itemsFromText('# Java\n- [x] Streams\n- [ ] Records\n* Generics\n1. Modules\n\nplain line\n', '2026-12-08')).toEqual([
      { title: 'Streams', done: '2026-12-08' }, { title: 'Records', done: '' }, { title: 'Generics', done: '' },
      { title: 'Modules', done: '' }, { title: 'plain line', done: '' },
    ]);
  });

  it('creates a list with items and numbered ids', async () => {
    const store = await storeWith({});
    await createFeed(store, 'Questions', [{ title: 'A, b', done: '' }, { title: 'C', done: '2026-12-01' }]);
    expect(await store.readText('feeds/Questions.csv')).toBe('id,title,done\n1,"A, b",\n2,C,2026-12-01\n');
  });
});


describe('lists from pattern notes', () => {
  it('makes each note a pattern and its checkboxes the items', () => {
    expect(itemsFromNotes([
      { title: 'Sliding Window Pattern', text: '# Sliding\n## Practice\n- [x] Max sum\n- [ ] Longest substring\n' },
      { title: 'Heap', text: 'no boxes here' },
    ], '2026-12-08')).toEqual([
      { title: 'Max sum', done: '2026-12-08', pattern: 'Sliding Window Pattern' },
      { title: 'Longest substring', done: '', pattern: 'Sliding Window Pattern' },
    ]);
  });

  it('writes a pattern column when items have patterns', async () => {
    const store = await storeWith({});
    await createFeed(store, 'DSA', [{ title: 'Max sum', done: '', pattern: 'Sliding Window' }]);
    expect(await store.readText('feeds/DSA.csv')).toBe('id,title,pattern,done\n1,Max sum,Sliding Window,\n');
  });
});

describe('deleteFeed (whole list)', () => {
  const files = () => ({
    'feeds/code.csv': 'title,done\nTwo sum,2026-12-01\nLRU,\n',
    'feeds/study.csv': 'title\nArrays\n',
    'tasks.csv': [
      'id,title,status,source,ref,parent',
      't-1,LRU,split,feed,code.csv#LRU,',
      't-2,LRU part 1,todo,part,,t-1',
      't-3,Revise: Two sum,todo,revise,code.csv#Two sum@1,',
      't-4,Re-solve: Two sum,todo,practice,code.csv#~mix@2026-12-08,',
      't-5,Arrays,todo,feed,study.csv#Arrays,',
      't-6,Call bank,todo,manual,,',
    ].join('\n'),
    'done.csv': 'id,title,source,ref,created,done,outcome\nt-7,Two sum,feed,code.csv#Two sum,,2026-12-01,done\nt-8,Old,manual,,,2026-11-01,done\n',
    'rules.yaml': 'feeds:\n  default:\n    per_day: 1\n  code.csv: { revision: mix }   # coding\n  study.csv:\n    revise_after_days: [1, 3]\n\nweek:\n  starts_on: Mon\n',
  });

  it('counts what would go, without changing anything', async () => {
    const { deleteFeed } = await import('./lists.js');
    const store = await storeWith(files());
    expect(await deleteFeed(store, 'code.csv', { dryRun: true })).toEqual({ items: 2, open: 4, finished: 1 });
    expect(await store.readText('feeds/code.csv')).not.toBeNull();
  });

  it('removes the file, its open tasks (and split parts), its history and its settings line', async () => {
    const { deleteFeed } = await import('./lists.js');
    const store = await storeWith(files());
    expect(await deleteFeed(store, 'code.csv')).toEqual({ items: 2, open: 4, finished: 1 });
    expect(await store.readText('feeds/code.csv')).toBeNull();
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.id)).toEqual(['t-5', 't-6']);
    expect((await rowsOf(store, 'done.csv')).map((t) => t.id)).toEqual(['t-8']);
    expect(await store.readText('rules.yaml')).toBe('feeds:\n  default:\n    per_day: 1\n  study.csv:\n    revise_after_days: [1, 3]\n\nweek:\n  starts_on: Mon\n');
  });

  it('removes a block-style settings entry too, and works without rules.yaml', async () => {
    const { deleteFeed } = await import('./lists.js');
    const store = await storeWith(files());
    await deleteFeed(store, 'study.csv');
    expect(await store.readText('rules.yaml')).toBe('feeds:\n  default:\n    per_day: 1\n  code.csv: { revision: mix }   # coding\n\nweek:\n  starts_on: Mon\n');
    const bare = await storeWith({ 'feeds/x.md': '- [ ] a\n' });
    expect(await deleteFeed(bare, 'x.md')).toEqual({ items: 1, open: 0, finished: 0 });
    expect(await bare.readText('rules.yaml')).toBeNull();
  });
});

describe('tasks that no longer fit a list\'s new settings', () => {
  const rows = [
    { id: 't-1', title: 'Arrays', status: 'todo', source: 'feed', ref: 'code.csv#Arrays', created: '2026-12-01', show_from: '' },
    { id: 't-2', title: 'Trees', status: 'todo', source: 'feed', ref: 'code.csv#Trees', created: '2026-12-02', show_from: '' },
    { id: 't-3', title: 'Revise: Heaps', status: 'todo', source: 'revise', ref: 'code.csv#Heaps@1', created: '2026-12-03', show_from: '' },
    { id: 't-4', title: 'Revise: Tries', status: 'todo', source: 'revise', ref: 'code.csv#Tries@4', created: '2026-12-03', show_from: '2026-12-20' },
    { id: 't-5', title: 'Re-solve: Two sum', status: 'todo', source: 'practice', ref: 'code.csv#~mix@2026-12-08', created: '2026-12-08', show_from: '' },
    { id: 't-6', title: 'Part', status: 'todo', source: 'part', ref: '', parent: 't-2', created: '2026-12-04', show_from: '' },
    { id: 't-7', title: 'Other list', status: 'todo', source: 'feed', ref: 'study.csv#A', created: '2026-12-01', show_from: '' },
  ];
  const ids = (list) => list.map((t) => t.id);

  it('finds feed items when the list is off Today, or beyond the new number at a time (newest first to go)', async () => {
    const { tasksOutOfStep } = await import('./lists.js');
    const off = rulesFrom('feeds:\n  code.csv: { per_day: 0, revision: spaced, revise_after_days: [1, 3, 7, 21] }\n');
    expect(ids(tasksOutOfStep(rows, off, 'code.csv'))).toEqual(['t-1', 't-2', 't-5', 't-6']); // t-5: a mix re-solve, but the method is spaced
    const one = rulesFrom('feeds:\n  code.csv: { per_day: 1, revision: spaced, revise_after_days: [1, 3, 7, 21] }\n');
    expect(ids(tasksOutOfStep(rows, one, 'code.csv'))).toEqual(['t-2', 't-5', 't-6']);
  });

  it('finds revisions and re-solves the new method no longer makes', async () => {
    const { tasksOutOfStep } = await import('./lists.js');
    const mix = rulesFrom('feeds:\n  code.csv: { per_day: 2, revision: mix }\n');
    expect(ids(tasksOutOfStep(rows, mix, 'code.csv'))).toEqual(['t-3', 't-4']);
    const shorter = rulesFrom('feeds:\n  code.csv: { per_day: 2, revision: spaced, revise_after_days: [1, 3] }\n');
    expect(ids(tasksOutOfStep(rows, shorter, 'code.csv'))).toEqual(['t-4', 't-5']);
  });

  it('removes tasks (and their parts) without recording them as finished', async () => {
    const { removeTasks } = await import('./lists.js');
    const store = await storeWith({ 'tasks.csv': 'id,title,status,parent\nt-1,A,todo,\nt-2,B,split,\nt-3,B part,todo,t-2\nt-4,C,todo,\n' });
    expect(await removeTasks(store, ['t-1', 't-2'])).toBe(3);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.id)).toEqual(['t-4']);
    expect(await store.readText('done.csv')).toBeNull();
  });
});

describe('size per list', () => {
  it('new items from a list use its size and minutes', async () => {
    const r = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  impl.csv: { size: big, minutes: 120 }\n');
    const store = await storeWith({ 'feeds/impl.csv': 'title\nBuild cache\n', 'feeds/s.csv': 'title\nArrays\n' });
    await dailyRun(store, r, NOW, seqRandom());
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.size, t.minutes])).toEqual([['Build cache', 'big', '120'], ['Arrays', 'medium', '']]);
  });

  it('changing a list\'s size updates its open items', async () => {
    const { applyListSize } = await import('./lists.js');
    const store = await storeWith({ 'tasks.csv': 'id,title,status,size,minutes,source,ref\nt-1,A,todo,medium,,feed,impl.csv#A\nt-2,Revise: B,todo,small,,revise,impl.csv#B@1\nt-3,C,todo,medium,,feed,s.csv#C\n' });
    const r = rulesFrom('feeds:\n  impl.csv: { size: small, minutes: 20 }\n');
    expect(await applyListSize(store, r, 'impl.csv')).toBe(1);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.id, t.size, t.minutes])).toEqual([['t-1', 'small', '20'], ['t-2', 'small', ''], ['t-3', 'medium', '']]);
  });
});
