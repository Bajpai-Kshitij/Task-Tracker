// Away periods (vacation, leave): away.csv in a profile, columns from,to,note.
// While away, the daily run adds nothing, Today is empty, habits are not due
// and there are no habit or reminder alerts.
import { addDays } from './localDate.js';
import { readTable, writeTable } from './store/tables.js';

export const AWAY_FILE = 'away.csv';
const COLUMNS = ['from', 'to', 'note'];
const byFrom = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);

export async function readAway(store) {
  return (await readTable(store, AWAY_FILE, COLUMNS)).rows
    .map((r) => ({ from: (r.from ?? '').trim(), to: (r.to ?? '').trim(), note: r.note ?? '' }))
    .filter((r) => r.from && r.to)
    .sort(byFrom);
}

/** The away period covering `date`, or null. */
export function awayOn(ranges, date) {
  return ranges.find((r) => r.from <= date && date <= r.to) ?? null;
}

/** Adds (index null) or changes an away period. Index is in readAway order. */
export async function saveAway(store, index, { from, to, note = '' }) {
  for (const [k, v] of [['from', from], ['to', to]]) {
    try { addDays(v, 0); } catch { throw new Error(`"${k}" must be a date`); }
  }
  if (to < from) throw new Error('"to" is before "from"');
  const rows = await readAway(store);
  const row = { from, to, note: String(note).trim() };
  if (index === null) rows.push(row); else rows[index] = row;
  await writeTable(store, AWAY_FILE, COLUMNS, rows.sort(byFrom));
}

export async function deleteAway(store, index) {
  const rows = await readAway(store);
  rows.splice(index, 1);
  await writeTable(store, AWAY_FILE, COLUMNS, rows);
}
