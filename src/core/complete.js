// Finishing a task (done or dropped): move it to done.csv and update where it
// came from.
//   feed      → date (or tick) in the feed file; dropped = "skipped"; next item
//               pulled; revision 1 scheduled when done
//   revise    → next revision round scheduled from today (when done)
//   recurring → last_done in recurring.csv (this occurrence is over either way)
//   reminder  → done in reminders.csv
//   part      → when the last part of a split task finishes, the task finishes
import { addDays, toLocalDate } from './localDate.js';
import { feedRule, revisionMethod } from './rules/rules.js';
import { appendDone, makeTask, parseRef, readTasks, writeTasks } from './tasks/taskFiles.js';
import { markFeedDone, topUpFeed } from './feeds/feeds.js';
import { markListRow, RECURRING_FILE, REMINDERS_FILE } from './sources.js';

function addRevision(title, file, key, round, showFrom, rules, ctx) {
  const task = makeTask({
    title: `Revise: ${title}`, source: 'revise', ref: `${file}#${key}@${round}`,
    important: feedRule(rules, file).important, size: 'small', show_from: showFrom,
  }, ctx);
  ctx.table.rows.push(task);
  return task;
}

/** Records `task` (already removed from the table) and updates its source. */
async function settle(store, rules, task, outcome, ctx, out) {
  const { today, table } = ctx;
  await appendDone(store, task, today, outcome);
  const done = outcome === 'done';

  if (task.source === 'feed') {
    const { file, key } = parseRef(task.ref);
    await markFeedDone(store, file, key, done ? today : 'skipped');
    out.added.push(...await topUpFeed(store, rules, file, ctx, out.problems));
    const gaps = feedRule(rules, file).revise_after_days;
    if (done && gaps.length && revisionMethod(rules, file) === 'spaced') out.added.push(addRevision(task.title, file, key, 1, addDays(today, gaps[0]), rules, ctx));
  } else if (task.source === 'revise') {
    const { file, key, round } = parseRef(task.ref, true);
    const gaps = feedRule(rules, file).revise_after_days;
    if (done && round < gaps.length && revisionMethod(rules, file) === 'spaced') {
      const title = task.title.replace(/^Revise: /, '');
      out.added.push(addRevision(title, file, key, round + 1, addDays(today, gaps[round] - gaps[round - 1]), rules, ctx));
    }
  } else if (task.source === 'recurring') {
    await markListRow(store, RECURRING_FILE, parseRef(task.ref).key, 'last_done', today);
  } else if (task.source === 'reminder') {
    await markListRow(store, REMINDERS_FILE, parseRef(task.ref).key, 'done', today);
  } else if (task.source === 'part' && task.parent && !table.rows.some((t) => t.parent === task.parent)) {
    const index = table.rows.findIndex((t) => t.id === task.parent);
    if (index >= 0) {
      const [parent] = table.rows.splice(index, 1);
      await settle(store, rules, parent, outcome, ctx, out);
    }
  }
}

async function finishTask(store, rules, id, outcome, now, random) {
  const today = toLocalDate(now, rules.day.starts_at);
  const table = await readTasks(store);
  const index = table.rows.findIndex((t) => t.id === id);
  if (index < 0) throw new Error(`No open task with id "${id}"`);
  const [task] = table.rows.splice(index, 1);
  const out = { today, added: [], problems: [] };
  await settle(store, rules, task, outcome, { today, table, random }, out);
  await writeTasks(store, table);
  return out;
}

/** @returns {Promise<{today: string, added: object[], problems: string[]}>} */
export const completeTask = (store, rules, id, now = new Date(), random = Math.random) =>
  finishTask(store, rules, id, 'done', now, random);

/** Removes a task without doing it (recorded as "dropped"). */
export const dropTask = (store, rules, id, now = new Date(), random = Math.random) =>
  finishTask(store, rules, id, 'dropped', now, random);
