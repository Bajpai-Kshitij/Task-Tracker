// Changes you make to tasks from the app: capture, edit, matrix moves,
// postpone, pause and split. Completing and dropping live in complete.js.
import { addDays, toLocalDate } from '../localDate.js';
import { classify } from './plan.js';
import { makeTask, readTasks, SIZES, writeTasks } from './taskFiles.js';

function checkDate(value, field) {
  if (value === '' || value == null) return '';
  try { addDays(value, 0); } catch { throw new Error(`${field} must be a date like 2026-12-31`); }
  return value;
}

function checkSize(value, fallback) {
  const size = value ?? fallback;
  if (!SIZES.includes(size)) throw new Error(`size must be one of ${SIZES.join(', ')}`);
  return size;
}

function checkMinutes(value) {
  const v = String(value ?? '').trim();
  if (v === '') return '';
  if (!/^[1-9]\d*$/.test(v)) throw new Error('minutes must be a whole number above 0');
  return v;
}

function checkTitle(value) {
  const title = String(value ?? '').trim();
  if (!title) throw new Error('A task needs a title');
  return title;
}

async function withTask(store, id, change) {
  const table = await readTasks(store);
  const task = table.rows.find((t) => t.id === id);
  if (!task) throw new Error(`No open task with id "${id}"`);
  const result = await change(task, table);
  await writeTasks(store, table);
  return result;
}

/**
 * @param {{title: string, important?: boolean, urgent?: boolean, size?: string, due?: string, notes?: string}} form
 */
export async function addTask(store, rules, form, now = new Date(), random = Math.random) {
  const today = toLocalDate(now, rules.day.starts_at);
  const fields = {
    title: checkTitle(form.title),
    source: 'manual',
    important: form.important ?? rules.importance.default,
    urgent: form.urgent ? 'true' : '',
    size: checkSize(form.size, rules.size.default),
    due: checkDate(form.due, 'due'),
    minutes: checkMinutes(form.minutes),
    notes: String(form.notes ?? '').trim(),
  };
  const table = await readTasks(store);
  const task = makeTask(fields, { today, table, random });
  table.rows.push(task);
  await writeTasks(store, table);
  return task;
}

const EDITABLE = {
  title: checkTitle,
  important: (v) => (v ? 'true' : 'false'),
  urgent: (v) => (v ? 'true' : 'false'),
  size: (v) => checkSize(v),
  due: (v) => checkDate(v, 'due'),
  show_from: (v) => checkDate(v, 'show_from'),
  minutes: checkMinutes,
  notes: (v) => String(v ?? '').trim(),
};

export async function updateTask(store, id, changes) {
  for (const key of Object.keys(changes)) if (!(key in EDITABLE)) throw new Error(`Cannot change "${key}" from the app`);
  return withTask(store, id, (task) => {
    for (const [key, value] of Object.entries(changes)) task[key] = EDITABLE[key](value);
    return task;
  });
}

/** Sets importance and the urgent flag for quadrant 1-4. */
export async function moveToQuadrant(store, rules, id, quadrant, now = new Date()) {
  if (![1, 2, 3, 4].includes(quadrant)) throw new Error('quadrant must be 1, 2, 3 or 4');
  const today = toLocalDate(now, rules.day.starts_at);
  return withTask(store, id, (task) => {
    task.important = quadrant <= 2 ? 'true' : 'false';
    task.urgent = quadrant === 1 || quadrant === 3 ? 'true' : 'false';
    const wantsCalm = quadrant === 2 || quadrant === 4;
    return { stillUrgent: wantsCalm && classify(task, today, rules).urgent };
  });
}

/** Hides a task until `date`. `ask` is true once it has been postponed too often. */
export async function postponeTask(store, rules, id, date, now = new Date()) {
  const today = toLocalDate(now, rules.day.starts_at);
  checkDate(date, 'date');
  if (!date || date <= today) throw new Error('Postpone date must be after today');
  return withTask(store, id, (task) => {
    const postponed = (parseInt(task.postponed, 10) || 0) + 1;
    task.show_from = date;
    task.postponed = String(postponed);
    return { postponed, ask: postponed >= rules.automatic.ask_after_postponed };
  });
}

/** Shows a Later task on Today again. */
export const bringToToday = (store, id) => withTask(store, id, (task) => { task.show_from = ''; });
export const pauseTask = (store, id) => withTask(store, id, (task) => { task.status = 'paused'; });
export const resumeTask = (store, id) => withTask(store, id, (task) => { task.status = 'todo'; });

/**
 * Replaces a task on Today by its parts, shown one at a time. When the last
 * part is finished, the task itself is finished (see complete.js).
 * @param {{title: string, size?: string}[]} parts
 */
export async function splitTask(store, rules, id, parts, now = new Date(), random = Math.random) {
  if (!Array.isArray(parts) || parts.length < 2) throw new Error('Split into at least two parts');
  const clean = parts.map((p) => ({ title: checkTitle(p.title), size: checkSize(p.size, rules.size.default) }));
  const today = toLocalDate(now, rules.day.starts_at);
  return withTask(store, id, (task, table) => {
    if (task.status === 'split') throw new Error('This task is already split');
    task.status = 'split';
    const important = task.important !== 'false';
    return clean.map((p) => {
      const part = makeTask({ ...p, source: 'part', parent: task.id, important, due: task.due }, { today, table, random });
      table.rows.push(part);
      return part;
    });
  });
}
