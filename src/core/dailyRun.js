// The daily run (replaces the old DailyRefresh macro). Safe to run any number
// of times a day: everything it adds is keyed by its source, so a second run
// finds it already open and adds nothing.
import { toLocalDate } from './localDate.js';
import { readTasks, writeTasks } from './tasks/taskFiles.js';
import { addDueRecurring, addDueReminders } from './sources.js';
import { listFeedFiles, topUpFeed } from './feeds/feeds.js';

const naturalOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/**
 * @param {import('./store/port.js').Store} store one profile's folder
 * @param {object} rules from loadRules
 * @param {Date} [now]
 * @param {() => number} [random]
 * @returns {Promise<{today: string, added: object[], problems: string[]}>}
 */
export async function dailyRun(store, rules, now = new Date(), random = Math.random) {
  const today = toLocalDate(now, rules.day.starts_at);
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

  if (added.length) await writeTasks(store, table);
  return { today, added, problems: problems.sort(naturalOrder) };
}
