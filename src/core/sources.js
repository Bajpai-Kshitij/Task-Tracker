// recurring.csv and reminders.csv: hand-written lists the daily run reads.
//   recurring.csv: title, and one of: every (days) | days ("Mon Thu") | monthly ("4", "1 15") | yearly ("12-25");
//                  optional end, important, size (small by default), last_done
//   reminders.csv: title, on, repeat ('' once | yearly | monthly | weekly), important, size,
//                  done (once) or last_done (repeating)
// Tasks from both are due on their day, so they are urgent (Do first / Quick).
// Optional "id" column; otherwise the title is the key.
import { readTable, writeTable } from './store/tables.js';
import { addDays, daysBetween, weekday } from './localDate.js';
import { WEEKDAYS } from './rules/rules.js';
import { appendDone, makeTask, parseBool, SIZES } from './tasks/taskFiles.js';

export const RECURRING_FILE = 'recurring.csv';
export const REMINDERS_FILE = 'reminders.csv';

const isDate = (s) => { try { addDays(s, 0); return true; } catch { return false; } };

/** Reads a list file, reporting broken rows; returns valid rows with their key. */
async function readList(store, path, check, problems) {
  let table;
  try { table = await readTable(store, path, []); } catch (e) { problems.push(e.message); return []; }
  if (table.rows.length && !table.header.includes('title')) {
    problems.push(`${path}: needs a "title" column`);
    return [];
  }
  const seen = new Set();
  const out = [];
  table.rows.forEach((row, i) => {
    const where = `${path} row ${i + 2}`;
    const title = (row.title ?? '').trim();
    if (!title) return;
    const key = (row.id ?? '').trim() || title;
    if (seen.has(key)) { problems.push(`${where}: "${key}" appears twice; give one an id column`); return; }
    seen.add(key);
    const error = check(row);
    if (error) { problems.push(`${where}: ${error}`); return; }
    out.push({ row, key, title });
  });
  return out;
}

function commonFields(row, rules) {
  const important = parseBool(row.important, rules.importance.default);
  const size = (row.size ?? '').trim() || 'small';
  if (important === null) return { error: 'important must be true or false' };
  if (!SIZES.includes(size)) return { error: `size must be one of ${SIZES.join(', ')}` };
  return { important, size };
}

const splitDays = (cell) => String(cell ?? '').split(/[\s,;]+/).filter(Boolean);

const splitNums = (cell) => String(cell ?? '').split(/[\s,;]+/).filter(Boolean);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function checkRecurring(row, rules) {
  const every = (row.every ?? '').trim();
  if (every !== '' && !/^[1-9]\d*$/.test(every)) return 'every must be a whole number of days';
  if (splitNums(row.monthly).some((d) => !/^\d+$/.test(d) || +d < 1 || +d > 31)) return 'monthly must be days of the month 1-31, e.g. "4" or "1 15"';
  const yearly = (row.yearly ?? '').trim();
  if (yearly) {
    const m = /^(\d{2})-(\d{2})$/.exec(yearly);
    if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > daysInMonth(2028, +m[1])) return 'yearly must be a date like 12-25 (month-day)';
  }
  const bad = splitDays(row.days).find((d) => !WEEKDAYS.includes(d));
  if (bad) return `"${bad}" is not a weekday (use ${WEEKDAYS.join(', ')})`;
  for (const col of ['end', 'last_done']) {
    const v = (row[col] ?? '').trim();
    if (v && !isDate(v)) return `${col} must be a date like 2026-12-31`;
  }
  return commonFields(row, rules).error;
}

const REPEATS = ['', 'yearly', 'monthly', 'weekly'];

/** Whether a repeating reminder starting on `start` falls on `date`. */
export function reminderOccursOn(repeat, start, date) {
  if (date < start) return false;
  const [y, m, d] = date.split('-').map(Number);
  if (repeat === 'yearly') {
    const md = start.slice(5);
    return date.slice(5) === md || (md === '02-29' && date.slice(5) === '02-28' && daysInMonth(y, 2) === 28);
  }
  if (repeat === 'monthly') {
    const want = Number(start.slice(8));
    const last = daysInMonth(y, m);
    return d === want || (d === last && want > last);
  }
  if (repeat === 'weekly') return weekday(start) === weekday(date);
  return false;
}

export function checkReminder(row, rules) {
  const on = (row.on ?? '').trim();
  if (!isDate(on)) return 'on must be a date like 2026-12-31';
  if (!REPEATS.includes((row.repeat ?? '').trim())) return 'repeat must be yearly, monthly or weekly (or empty for once)';
  const done = (row.done ?? '').trim();
  if (done && !isDate(done)) return 'done must be a date like 2026-12-31';
  return commonFields(row, rules).error;
}

const isOpen = (table, ref) => table.rows.some((t) => t.ref === ref);

/** Whether a recurring row falls on `today` (yearly, else monthly, else weekdays / every N days). */
function isDueToday(row, today, last) {
  if (last === today) return false;
  const [y, m, d] = today.split('-').map(Number);
  const yearly = (row.yearly ?? '').trim();
  if (yearly) {
    const md = today.slice(5);
    return md === yearly || (yearly === '02-29' && md === '02-28' && daysInMonth(y, 2) === 28);
  }
  const monthly = splitNums(row.monthly).map(Number);
  if (monthly.length) {
    const lastDay = daysInMonth(y, m);
    return monthly.includes(d) || (d === lastDay && monthly.some((x) => x > lastDay));
  }
  const days = splitDays(row.days);
  const every = Number((row.every ?? '').trim() || 1);
  return (days.length === 0 || days.includes(weekday(today))) && (!last || daysBetween(last, today) >= every);
}

/** Adds recurring tasks due today. Mutates ctx.table.rows; returns added rows. */
export async function addDueRecurring(store, rules, ctx, problems) {
  const today = ctx.today;
  const added = [];
  for (const { row, key, title } of await readList(store, RECURRING_FILE, (r) => checkRecurring(r, rules), problems)) {
    const ref = `${RECURRING_FILE}#${key}`;
    const last = (row.last_done ?? '').trim();
    const end = (row.end ?? '').trim();
    const due = isDueToday(row, today, last) && (!end || today <= end);
    if (!due) continue;
    const old = ctx.table.rows.find((t) => t.ref === ref);
    if (old) {
      // Still open from an earlier day: keep it, or record it as missed.
      if (rules.automatic.carry_over_unfinished || old.created >= today) continue;
      ctx.table.rows.splice(ctx.table.rows.indexOf(old), 1);
      await appendDone(store, old, today, 'missed');
      ctx.changed = true;
    }
    const { important, size } = commonFields(row, rules);
    const task = makeTask({ title, source: 'recurring', ref, important, size, due: today }, ctx);
    ctx.table.rows.push(task);
    added.push(task);
  }
  return added;
}

/** Adds reminders whose date has come and that are not done yet. */
export async function addDueReminders(store, rules, ctx, problems) {
  const added = [];
  for (const { row, key, title } of await readList(store, REMINDERS_FILE, (r) => checkReminder(r, rules), problems)) {
    const ref = `${REMINDERS_FILE}#${key}`;
    const repeat = (row.repeat ?? '').trim();
    if (isOpen(ctx.table, ref)) continue;
    if (repeat) {
      if (!reminderOccursOn(repeat, row.on.trim(), ctx.today) || (row.last_done ?? '').trim() === ctx.today) continue;
    } else if ((row.done ?? '').trim() || row.on.trim() > ctx.today) continue;
    const { important, size } = commonFields(row, rules);
    const task = makeTask({ title, source: 'reminder', ref, important, size, due: repeat ? ctx.today : row.on.trim() }, ctx);
    ctx.table.rows.push(task);
    added.push(task);
  }
  return added;
}

/** A reminder is done: once → done; repeating → last_done (it comes back next time). */
export async function markReminderDone(store, key, today) {
  const table = await readTable(store, REMINDERS_FILE, ['title']);
  const row = table.rows.find((r) => ((r.id ?? '').trim() || (r.title ?? '').trim()) === key);
  await markListRow(store, REMINDERS_FILE, key, (row?.repeat ?? '').trim() ? 'last_done' : 'done', today);
}

/** Writes `today` into `column` of the row with `key`; adds the column if needed. */
export async function markListRow(store, path, key, column, today) {
  const table = await readTable(store, path, ['title', column]);
  const row = table.rows.find((r) => ((r.id ?? '').trim() || (r.title ?? '').trim()) === key);
  if (!row) return;
  row[column] = today;
  await writeTable(store, path, table.header, table.rows);
}
