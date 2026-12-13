// The daily run (replaces the old DailyRefresh macro). Safe to run any number
// of times a day: everything it adds is keyed by its source, so a second run
// finds it already open and adds nothing.
import { toLocalDate } from './localDate.js';
import { readTasks, writeTasks } from './tasks/taskFiles.js';
import { addDueRecurring, addDueReminders } from './sources.js';
import { listFeedFiles, topUpFeed } from './feeds/feeds.js';
import { addPracticeTasks } from './feeds/practice.js';
import { readTable } from './store/tables.js';
import { DONE_COLUMNS, DONE_FILE } from './tasks/taskFiles.js';
import { classify } from './tasks/plan.js';
import { daysBetween } from './localDate.js';
import { awayOn, readAway } from './away.js';

const naturalOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/**
 * @param {import('./store/port.js').Store} store one profile's folder
 * @param {object} rules from loadRules
 * @param {Date} [now]
 * @param {() => number} [random]
 * @returns {Promise<{today: string, added: object[], paused: object[], problems: string[], away: object|null}>}
 */
export async function dailyRun(store, rules, now = new Date(), random = Math.random) {
  const today = toLocalDate(now, rules.day.starts_at);
  const away = awayOn(await readAway(store).catch(() => []), today);
  if (away) return { today, added: [], paused: [], problems: [], away };
  const table = await readTasks(store);
  const ctx = { today, table, random };
  const problems = [];

  const added = [
    ...await addDueRecurring(store, rules, ctx, problems),
    ...await addDueReminders(store, rules, ctx, problems),
  ];
  for (const name of await listFeedFiles(store)) {
    added.push(...await topUpFeed(store, rules, name, ctx, problems));
  }
  const doneRows = (await readTable(store, DONE_FILE, DONE_COLUMNS).catch(() => ({ rows: [] }))).rows;
  added.push(...await addPracticeTasks(store, rules, ctx, doneRows));

  // Repeating tasks and reminders are due on their day; older ones had no date.
  for (const t of table.rows) {
    if (['recurring', 'reminder'].includes(t.source) && !t.due && t.created) { t.due = t.created; ctx.changed = true; }
  }
  const paused = pauseStale(table.rows, today, rules);
  if (added.length || paused.length || ctx.changed) await writeTasks(store, table);
  return { today, added, paused, problems: problems.sort(naturalOrder), away: null };
}

/** Quadrant 4 tasks (not important, not urgent) go quiet after N days. */
function pauseStale(rows, today, rules) {
  const days = rules.automatic.pause_not_important_after_days;
  if (days === 0) return [];
  const paused = [];
  for (const t of rows) {
    if (!['', 'todo'].includes(t.status) || !t.created) continue;
    let age;
    try { age = daysBetween(t.created, today); } catch { continue; }
    if (age >= days && classify(t, today, rules).quadrant === 4) {
      t.status = 'paused';
      paused.push(t);
    }
  }
  return paused;
}
