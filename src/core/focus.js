// Focus timer log: focus.csv with one row per finished or stopped session.
import { toLocalDate } from './localDate.js';
import { readTable, writeTable } from './store/tables.js';

export const FOCUS_FILE = 'focus.csv';
const COLUMNS = ['date', 'task', 'title', 'minutes'];

export async function logFocus(store, rules, task, minutes, now = new Date()) {
  if (!(minutes > 0)) throw new Error('Focus minutes must be more than 0');
  const table = await readTable(store, FOCUS_FILE, COLUMNS);
  table.rows.push({
    date: toLocalDate(now, rules.day.starts_at), task: task.id, title: task.title,
    minutes: String(Math.max(1, Math.round(minutes))),
  });
  await writeTable(store, FOCUS_FILE, table.header, table.rows);
}

export async function readFocus(store) {
  return (await readTable(store, FOCUS_FILE, COLUMNS)).rows;
}

/** Total minutes between two dates, and per task (most first). */
export function focusSummary(rows, from, to) {
  const byTask = new Map();
  let minutes = 0;
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const m = parseInt(r.minutes, 10) || 0;
    minutes += m;
    const entry = byTask.get(r.task) ?? { title: r.title, minutes: 0 };
    entry.minutes += m;
    entry.title = r.title;
    byTask.set(r.task, entry);
  }
  return { minutes, byTask: [...byTask.values()].sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title)) };
}
