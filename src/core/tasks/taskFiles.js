// tasks.csv (open tasks) and done.csv (history). Cells stay strings so the
// files remain hand-editable; helpers here convert where needed.
import { newId } from '../ids.js';
import { readTable, writeTable } from '../store/tables.js';

export const TASKS_FILE = 'tasks.csv';
export const DONE_FILE = 'done.csv';

export const TASK_COLUMNS = [
  'id', 'title', 'status', 'important', 'urgent', 'due', 'show_from',
  'size', 'minutes', 'source', 'ref', 'parent', 'created', 'postponed', 'notes',
];
export const DONE_COLUMNS = ['id', 'title', 'source', 'ref', 'created', 'done', 'outcome'];
export const SIZES = ['small', 'medium', 'big'];

/** 'true'/'yes'/'1' → true, 'false'/'no'/'0' → false, '' → fallback, else null. */
export function parseBool(cell, fallback) {
  const v = String(cell ?? '').trim().toLowerCase();
  if (v === '') return fallback;
  if (['true', 'yes', 'y', '1'].includes(v)) return true;
  if (['false', 'no', 'n', '0'].includes(v)) return false;
  return null;
}

/**
 * Splits a ref like "study.csv#12" or "study.csv#12@2" (revision round 2).
 * @returns {{file: string, key: string, round: number}}
 */
export function parseRef(ref, withRound = false) {
  const hash = ref.indexOf('#');
  const file = ref.slice(0, hash);
  let key = ref.slice(hash + 1);
  let round = 0;
  if (withRound) {
    const at = key.lastIndexOf('@');
    round = Number(key.slice(at + 1));
    key = key.slice(0, at);
  }
  return { file, key, round };
}

export const readTasks = (store) => readTable(store, TASKS_FILE, TASK_COLUMNS);
export const writeTasks = (store, table) => writeTable(store, TASKS_FILE, table.header, table.rows);

export async function appendDone(store, task, today, outcome) {
  const table = await readTable(store, DONE_FILE, DONE_COLUMNS);
  table.rows.push({
    id: task.id, title: task.title, source: task.source ?? '', ref: task.ref ?? '',
    created: task.created ?? '', done: today, outcome,
  });
  await writeTable(store, DONE_FILE, table.header, table.rows);
}

/**
 * Builds a new open-task row with a fresh id.
 * @param {object} fields title, source, ref, important (bool), size, show_from…
 * @param {{today: string, table: {rows: object[]}, random: () => number}} ctx
 */
export function makeTask(fields, { today, table, random }) {
  const taken = new Set(table.rows.map((r) => r.id));
  const row = {};
  for (const col of TASK_COLUMNS) row[col] = '';
  Object.assign(row, {
    ...fields,
    id: newId('t', random, taken),
    status: 'todo',
    important: fields.important ? 'true' : 'false',
    created: today,
  });
  return row;
}
