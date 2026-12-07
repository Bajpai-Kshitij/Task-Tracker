// Ticking a task: move it to done.csv and update where it came from.
//   feed      → date (or tick) in the feed file, next item pulled, revision 1 scheduled
//   revise    → next revision round scheduled from today
//   recurring → last_done in recurring.csv
//   reminder  → done in reminders.csv
import { addDays, toLocalDate } from './localDate.js';
import { feedRule } from './rules/rules.js';
import { appendDone, makeTask, parseRef, readTasks, writeTasks } from './tasks/taskFiles.js';
import { markFeedDone, topUpFeed } from './feeds/feeds.js';
import { markListRow, RECURRING_FILE, REMINDERS_FILE } from './sources.js';

/** Adds the revision task for `round`, shown from `showFrom`. */
function addRevision(title, file, key, round, showFrom, rules, ctx) {
  const task = makeTask({
    title: `Revise: ${title}`, source: 'revise', ref: `${file}#${key}@${round}`,
    important: feedRule(rules, file).important, size: 'small', show_from: showFrom,
  }, ctx);
  ctx.table.rows.push(task);
  return task;
}

/**
 * @returns {Promise<{today: string, added: object[], problems: string[]}>}
 */
export async function completeTask(store, rules, id, now = new Date(), random = Math.random) {
  const today = toLocalDate(now, rules.day.starts_at);
  const table = await readTasks(store);
  const index = table.rows.findIndex((t) => t.id === id);
  if (index < 0) throw new Error(`No open task with id "${id}"`);
  const [task] = table.rows.splice(index, 1);
  const ctx = { today, table, random };
  const problems = [];
  const added = [];

  await appendDone(store, task, today, 'done');

  if (task.source === 'feed') {
    const { file, key } = parseRef(task.ref);
    await markFeedDone(store, file, key, today);
    added.push(...await topUpFeed(store, rules, file, ctx, problems));
    const gaps = feedRule(rules, file).revise_after_days;
    if (gaps.length) added.push(addRevision(task.title, file, key, 1, addDays(today, gaps[0]), rules, ctx));
  } else if (task.source === 'revise') {
    const { file, key, round } = parseRef(task.ref, true);
    const gaps = feedRule(rules, file).revise_after_days;
    if (round < gaps.length) {
      const title = task.title.replace(/^Revise: /, '');
      added.push(addRevision(title, file, key, round + 1, addDays(today, gaps[round] - gaps[round - 1]), rules, ctx));
    }
  } else if (task.source === 'recurring') {
    await markListRow(store, RECURRING_FILE, parseRef(task.ref).key, 'last_done', today);
  } else if (task.source === 'reminder') {
    await markListRow(store, REMINDERS_FILE, parseRef(task.ref).key, 'done', today);
  }

  await writeTasks(store, table);
  return { today, added, problems };
}
