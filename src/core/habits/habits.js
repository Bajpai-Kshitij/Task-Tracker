// Habits, one row each in habits/habits.csv; one mark per habit per day in
// habits/log.csv. No weekly reset: weeks are worked out from dates.
//   habits.csv: id, name, days ("" = every day, or "Mon Wed Fri"), created, archived
//   log.csv:    date, habit (id), status (done | na | missed), reason
import { newId } from '../ids.js';
import { addDays, toLocalDate } from '../localDate.js';
import { WEEKDAYS } from '../rules/rules.js';
import { readTable, writeTable } from '../store/tables.js';

export const HABITS_FILE = 'habits/habits.csv';
export const LOG_FILE = 'habits/log.csv';
const HABIT_COLUMNS = ['id', 'name', 'days', 'created', 'archived'];
const LOG_COLUMNS = ['date', 'habit', 'status', 'reason'];

function normaliseDays(days) {
  if (days === undefined || days === null || days === 'all' || days === '') return '';
  const list = Array.isArray(days) ? days : String(days).split(/[\s,;]+/).filter(Boolean);
  const bad = list.find((d) => !WEEKDAYS.includes(d));
  if (bad !== undefined) throw new Error(`"${bad}" is not a weekday (use ${WEEKDAYS.join(', ')})`);
  return WEEKDAYS.filter((d) => list.includes(d)).join(' ');
}

const isActive = (h) => !['true', 'yes', '1'].includes(String(h.archived ?? '').trim().toLowerCase());

export const readHabits = (store) => readTable(store, HABITS_FILE, HABIT_COLUMNS);
export async function activeHabits(store) {
  return (await readHabits(store)).rows.filter(isActive);
}

function checkName(name, rows, exceptId) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new Error('A habit needs a name');
  const clash = rows.find((h) => h.id !== exceptId && isActive(h) && h.name.toLowerCase() === clean.toLowerCase());
  if (clash) throw new Error(`A habit named "${clean}" already exists`);
  return clean;
}

export async function addHabit(store, rules, { name, days }, now = new Date(), random = Math.random) {
  const table = await readHabits(store);
  const habit = {
    id: newId('h', random, new Set(table.rows.map((h) => h.id))),
    name: checkName(name, table.rows),
    days: normaliseDays(days),
    created: toLocalDate(now, rules.day.starts_at),
    archived: '',
  };
  table.rows.push(habit);
  await writeTable(store, HABITS_FILE, table.header, table.rows);
  return habit;
}

async function changeHabit(store, id, change) {
  const table = await readHabits(store);
  const habit = table.rows.find((h) => h.id === id);
  if (!habit) throw new Error(`No habit with id "${id}"`);
  change(habit, table.rows);
  await writeTable(store, HABITS_FILE, table.header, table.rows);
  return habit;
}

export const updateHabit = (store, id, { name, days }) => changeHabit(store, id, (h, rows) => {
  if (name !== undefined) h.name = checkName(name, rows, id);
  if (days !== undefined) h.days = normaliseDays(days);
});
export const archiveHabit = (store, id) => changeHabit(store, id, (h) => { h.archived = 'true'; });

export async function readLog(store) {
  return (await readTable(store, LOG_FILE, LOG_COLUMNS)).rows;
}

/** Turns a mark into a log entry (or null to clear); throws on unknown reasons. */
function toEntry(rules, mark) {
  if (mark === null || mark === undefined) return null;
  if (mark.status === 'done') return { status: 'done', reason: '' };
  if (mark.reason !== undefined) {
    const { excused_reasons: excused, missed_reasons: missed } = rules.habits;
    if (excused.includes(mark.reason)) return { status: 'na', reason: mark.reason };
    if (missed.includes(mark.reason)) return { status: 'missed', reason: mark.reason };
    throw new Error(`Unknown reason "${mark.reason}". Use one of: ${[...excused, ...missed].join(', ')}`);
  }
  throw new Error('A mark is { status: "done" }, { reason } or null');
}

/**
 * Marks several habit days at once. Everything is checked before anything
 * is written. @param {{habitId: string, date: string, mark: object|null}[]} entries
 */
export async function markHabits(store, rules, entries, now = new Date()) {
  const today = toLocalDate(now, rules.day.starts_at);
  const ids = new Set((await readHabits(store)).rows.map((h) => h.id));
  const checked = entries.map(({ habitId, date, mark }) => {
    addDays(date, 0); // validates the date
    if (date > today) throw new Error('Cannot mark a future day');
    if (!ids.has(habitId)) throw new Error(`No habit with id "${habitId}"`);
    return { habitId, date, entry: toEntry(rules, mark) };
  });
  const table = await readTable(store, LOG_FILE, LOG_COLUMNS);
  let rows = table.rows;
  for (const { habitId, date, entry } of checked) {
    rows = rows.filter((r) => !(r.date === date && r.habit === habitId));
    if (entry) rows.push({ date, habit: habitId, ...entry });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  await writeTable(store, LOG_FILE, table.header, rows);
}

/**
 * Marks one day of a habit.
 * @param {{status: 'done'} | {reason: string} | null} mark null clears the day
 */
export async function markHabit(store, rules, habitId, date, mark, now = new Date()) {
  await markHabits(store, rules, [{ habitId, date, mark }], now);
}
