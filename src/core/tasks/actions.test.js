process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { addTask, updateTask, moveToQuadrant, postponeTask, pauseTask, resumeTask, splitTask } from './actions.js';
import { completeTask, dropTask } from '../complete.js';
import { dailyRun } from '../dailyRun.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from '../testing/fixtures.js';

const NOW = new Date('2026-12-08T03:30:00Z'); // Tue 8 Dec, 09:00 IST
const rules = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  default: { revise_after_days: [1, 3, 7, 21] }\n');
const tasksOf = (store) => rowsOf(store, 'tasks.csv');

async function withTask(fields = {}) {
  const store = await storeWith({});
  const task = await addTask(store, rules, { title: 'Write report', ...fields }, NOW, seqRandom());
  return { store, task };
}

describe('addTask (capture)', () => {
  it('writes a manual task with defaults from the rules', async () => {
    const { store, task } = await withTask({ title: '  Call bank, branch  ' });
    expect(task).toMatchObject({ title: 'Call bank, branch', source: 'manual', status: 'todo', important: 'true', size: 'medium', created: '2026-12-08' });
    expect(await tasksOf(store)).toEqual([task]);
  });

  it('takes importance, size, due, urgent and notes from the form', async () => {
    const { task } = await withTask({ important: false, size: 'small', due: '2026-12-09', urgent: true, notes: 'From: manager' });
    expect(task).toMatchObject({ important: 'false', size: 'small', due: '2026-12-09', urgent: 'true', notes: 'From: manager' });
  });

  it('rejects an empty title, a bad size or a bad date', async () => {
    const store = await storeWith({});
    await expect(addTask(store, rules, { title: ' ' }, NOW)).rejects.toThrow(/title/);
    await expect(addTask(store, rules, { title: 'x', size: 'huge' }, NOW)).rejects.toThrow(/size/);
    await expect(addTask(store, rules, { title: 'x', due: '9 Dec' }, NOW)).rejects.toThrow(/date/);
  });
});

describe('editing tasks', () => {
  it('updates allowed fields only', async () => {
    const { store, task } = await withTask();
    await updateTask(store, task.id, { title: 'Write summary', size: 'big', due: '', notes: 'n' });
    expect((await tasksOf(store))[0]).toMatchObject({ title: 'Write summary', size: 'big', notes: 'n' });
    await expect(updateTask(store, task.id, { source: 'feed' })).rejects.toThrow(/source/);
    await expect(updateTask(store, 't-nope0000', { title: 'x' })).rejects.toThrow(/t-nope0000/);
  });

  it('moves a task to a matrix quadrant, and says when a due date keeps it urgent', async () => {
    const { store, task } = await withTask({ due: '2026-12-09' });
    expect(await moveToQuadrant(store, rules, task.id, 4, NOW)).toEqual({ stillUrgent: true });
    expect((await tasksOf(store))[0]).toMatchObject({ important: 'false', urgent: 'false' });
    expect(await moveToQuadrant(store, rules, task.id, 1, NOW)).toEqual({ stillUrgent: false });
    expect((await tasksOf(store))[0]).toMatchObject({ important: 'true', urgent: 'true' });
  });

  it('postpones to a later date, counting postpones and asking after 3', async () => {
    const { store, task } = await withTask();
    expect(await postponeTask(store, rules, task.id, '2026-12-09', NOW)).toEqual({ postponed: 1, ask: false });
    await postponeTask(store, rules, task.id, '2026-12-10', NOW);
    expect(await postponeTask(store, rules, task.id, '2026-12-11', NOW)).toEqual({ postponed: 3, ask: true });
    expect((await tasksOf(store))[0].show_from).toBe('2026-12-11');
    await expect(postponeTask(store, rules, task.id, '2026-12-08', NOW)).rejects.toThrow(/after today/);
  });

  it('pauses and resumes', async () => {
    const { store, task } = await withTask();
    await pauseTask(store, task.id);
    expect((await tasksOf(store))[0].status).toBe('paused');
    await resumeTask(store, task.id);
    expect((await tasksOf(store))[0].status).toBe('todo');
  });
});

describe('splitTask', () => {
  it('hides the parent and adds parts that inherit importance and due date', async () => {
    const { store, task } = await withTask({ size: 'big', due: '2026-12-20', important: false });
    const parts = await splitTask(store, rules, task.id, [{ title: 'Outline', size: 'small' }, { title: 'Draft' }], NOW, seqRandom());
    const rows = await tasksOf(store);
    expect(rows[0]).toMatchObject({ id: task.id, status: 'split' });
    expect(rows.slice(1).map((r) => [r.title, r.size, r.parent, r.source, r.important, r.due])).toEqual([
      ['Outline', 'small', task.id, 'part', 'false', '2026-12-20'],
      ['Draft', 'medium', task.id, 'part', 'false', '2026-12-20'],
    ]);
    expect(parts).toHaveLength(2);
  });

  it('needs at least two named parts', async () => {
    const { store, task } = await withTask();
    await expect(splitTask(store, rules, task.id, [{ title: 'only' }], NOW)).rejects.toThrow(/two/);
    await expect(splitTask(store, rules, task.id, [{ title: 'a' }, { title: ' ' }], NOW)).rejects.toThrow(/title/);
  });

  it('completes the parent (and its feed item) when the last part is done', async () => {
    const store = await storeWith({ 'feeds/s.csv': 'title\nBig topic\nNext topic\n' });
    const random = seqRandom();
    await dailyRun(store, rules, NOW, random);
    const parent = (await tasksOf(store))[0];
    const [p1, p2] = await splitTask(store, rules, parent.id, [{ title: 'Half 1' }, { title: 'Half 2' }], NOW, random);

    await completeTask(store, rules, p1.id, NOW, random);
    expect((await tasksOf(store)).map((t) => t.title)).toEqual(['Big topic', 'Half 2']);

    await completeTask(store, rules, p2.id, NOW, random);
    expect((await rowsOf(store, 'done.csv')).map((d) => d.title)).toEqual(['Half 1', 'Half 2', 'Big topic']);
    expect(await store.readText('feeds/s.csv')).toBe('title,done\nBig topic,2026-12-08\nNext topic,\n');
    expect((await tasksOf(store)).map((t) => t.title)).toEqual(['Next topic', 'Revise: Big topic']);
  });
});

describe('dropTask', () => {
  it('moves the task to done.csv as dropped', async () => {
    const { store, task } = await withTask();
    await dropTask(store, rules, task.id, NOW);
    expect(await tasksOf(store)).toEqual([]);
    expect((await rowsOf(store, 'done.csv'))[0]).toMatchObject({ title: 'Write report', outcome: 'dropped' });
  });

  it('skips a feed item without scheduling a revision, and pulls the next', async () => {
    const store = await storeWith({ 'feeds/s.csv': 'title\nA\nB\n', 'feeds/c.md': '- [ ] X\n- [ ] Y\n' });
    const random = seqRandom();
    await dailyRun(store, rules, NOW, random);
    for (const t of await tasksOf(store)) await dropTask(store, rules, t.id, NOW, random);
    expect(await store.readText('feeds/s.csv')).toBe('title,done\nA,skipped\nB,\n');
    expect(await store.readText('feeds/c.md')).toBe('- [x] X\n- [ ] Y\n');
    expect((await tasksOf(store)).map((t) => t.title).sort()).toEqual(['B', 'Y']);
  });

  it('skips this occurrence of a recurring task', async () => {
    const store = await storeWith({ 'recurring.csv': 'title,every\nGym,1\n' });
    const random = seqRandom();
    await dailyRun(store, rules, NOW, random);
    await dropTask(store, rules, (await tasksOf(store))[0].id, NOW, random);
    expect((await rowsOf(store, 'recurring.csv'))[0].last_done).toBe('2026-12-08');
  });
});

describe('task minutes', () => {
  it('can be set when adding or editing, and must be a positive number', async () => {
    const { store, task } = await withTask({ minutes: '40' });
    expect(task.minutes).toBe('40');
    await updateTask(store, task.id, { minutes: '' });
    expect((await tasksOf(store))[0].minutes).toBe('');
    await expect(updateTask(store, task.id, { minutes: '-5' })).rejects.toThrow(/minutes/);
  });
});
