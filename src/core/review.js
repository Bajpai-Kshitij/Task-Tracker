// The weekly review: how last week went, and what is waiting.
import { addDays, toLocalDate, weekStart } from './localDate.js';
import { readTable } from './store/tables.js';
import { DONE_COLUMNS, DONE_FILE, readTasks } from './tasks/taskFiles.js';
import { classify } from './tasks/plan.js';
import { feedProgress, listFeedFiles } from './feeds/feeds.js';
import { activeHabits, readLog } from './habits/habits.js';
import { reasonsBreakdown, score } from './habits/stats.js';
import { focusSummary, readFocus } from './focus.js';

/** @param {'last'|'this'} which last full week, or this week so far */
export async function weeklyReview(store, rules, now = new Date(), which = 'last') {
  const today = toLocalDate(now, rules.day.starts_at);
  const thisWeek = weekStart(today, rules.week.starts_on);
  const from = which === 'this' ? thisWeek : addDays(thisWeek, -7);
  const to = addDays(from, 6);

  const tasks = { done: 0, dropped: 0, missed: 0 };
  for (const d of (await readTable(store, DONE_FILE, DONE_COLUMNS)).rows) {
    if (d.done >= from && d.done <= to && d.outcome in tasks) tasks[d.outcome]++;
  }

  const open = { 1: 0, 2: 0, 3: 0, 4: 0, paused: 0 };
  const postponed = [];
  for (const t of (await readTasks(store)).rows) {
    if (t.status === 'paused') { open.paused++; continue; }
    if (!['', 'todo', 'doing'].includes(t.status)) continue;
    open[classify(t, today, rules).quadrant]++;
    const n = parseInt(t.postponed, 10) || 0;
    if (n >= 2) postponed.push({ title: t.title, postponed: n });
  }
  postponed.sort((a, b) => b.postponed - a.postponed);

  const feeds = [];
  for (const name of await listFeedFiles(store)) feeds.push(await feedProgress(store, name));

  const log = await readLog(store);
  const habits = (await activeHabits(store)).map((h) => {
    const { scheduled, done, na, missed, pct } = score(h, log, from, to, today);
    return { name: h.name, scheduled, done, na, missed, pct };
  });

  return {
    week: { from, to },
    tasks,
    open,
    mostPostponed: postponed.slice(0, 3),
    feeds,
    habits,
    reasons: reasonsBreakdown(log, from, to),
    focus: focusSummary(await readFocus(store), from, to),
  };
}
