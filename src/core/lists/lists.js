// Editing the hand-kept lists from the app: reminders.csv, recurring.csv and
// the feed files. The files stay readable; titles are keys, so when a title
// changes the open task that came from it is renamed too.
import { formatCsv } from '../csv.js';
import { parseChecklist, setChecked } from '../markdown.js';
import { readTable, writeTable } from '../store/tables.js';
import { DONE_COLUMNS, DONE_FILE, readTasks, writeTasks } from '../tasks/taskFiles.js';
import { checkRecurring, checkReminder, RECURRING_FILE, REMINDERS_FILE } from '../sources.js';
import { FEEDS_DIR, readFeed } from '../feeds/feeds.js';
import { removeFeedRule } from '../rules/edit.js';
import { feedRule, revisionMethod } from '../rules/rules.js';

const KINDS = {
  reminders: { path: REMINDERS_FILE, columns: ['title', 'on', 'important', 'done'], check: checkReminder },
  recurring: { path: RECURRING_FILE, columns: ['title', 'every', 'days', 'monthly', 'yearly', 'important', 'size', 'last_done'], check: checkRecurring },
};
const keyOf = (row) => (row.id ?? '').trim() || (row.title ?? '').trim();

/** Renames open tasks (and their revisions) that point at `oldRef`. */
async function renameRefs(store, oldRef, newRef, title) {
  if (oldRef === newRef) return;
  const table = await readTasks(store);
  let changed = false;
  for (const t of table.rows) {
    if (t.ref === oldRef) { t.ref = newRef; t.title = title; changed = true; }
    else if (t.ref.startsWith(`${oldRef}@`)) { t.ref = newRef + t.ref.slice(oldRef.length); t.title = `Revise: ${title}`; changed = true; }
  }
  if (changed) await writeTasks(store, table);
}

export async function readList(store, kind) {
  const { path, columns } = KINDS[kind];
  return (await readTable(store, path, columns)).rows.map((row, index) => ({ index, row }));
}

/** Adds (index null) or changes a row; checks it like the daily run would. */
export async function saveListRow(store, rules, kind, index, values) {
  const { path, columns, check } = KINDS[kind];
  const table = await readTable(store, path, columns);
  const row = index === null ? Object.fromEntries(table.header.map((h) => [h, ''])) : table.rows[index];
  if (!row) throw new Error(`No row ${index} in ${path}`);
  const oldKey = index === null ? null : keyOf(row);
  for (const [k, v] of Object.entries(values)) row[k] = String(v ?? '').trim();
  if (!row.title) throw new Error('A title is needed');
  const error = check(row, rules);
  if (error) throw new Error(error);
  const key = keyOf(row);
  if (table.rows.some((r, i) => r !== row && i !== index && keyOf(r) === key)) throw new Error(`"${key}" is already in the list`);
  if (index === null) table.rows.push(row);
  await writeTable(store, path, table.header, table.rows);
  if (oldKey) await renameRefs(store, `${path}#${oldKey}`, `${path}#${key}`, row.title);
}

export async function deleteListRow(store, kind, index) {
  const { path, columns } = KINDS[kind];
  const table = await readTable(store, path, columns);
  table.rows.splice(index, 1);
  await writeTable(store, path, table.header, table.rows);
}

// ------------------------------------------------------------ feed items

export async function readFeedItems(store, name) {
  return (await readFeed(store, name)).items.map(({ key, title, done }) => ({ key, title, done }));
}

async function feedOrThrow(store, name) {
  const feed = await readFeed(store, name);
  if (feed.problems.length) throw new Error(feed.problems[0]);
  return feed;
}

const writeCsvFeed = (store, name, feed) => {
  const header = feed.csv.header.includes(feed.doneCol) ? feed.csv.header : [...feed.csv.header, feed.doneCol];
  return store.writeText(`${FEEDS_DIR}/${name}`, formatCsv(header, feed.csv.rows));
};

function replaceLine(text, line, content) {
  const lines = text.split('\n');
  if (content === null) lines.splice(line, 1); else lines[line] = content;
  return lines.join('\n');
}

/** Adds an item (key null) or renames one. */
export async function saveFeedItem(store, name, key, title) {
  const clean = String(title ?? '').trim();
  if (!clean) throw new Error('A title is needed');
  const feed = await feedOrThrow(store, name);
  const path = `${FEEDS_DIR}/${name}`;

  if (feed.kind === 'md') {
    if (key === null) {
      const text = feed.text === '' || feed.text.endsWith('\n') ? feed.text : `${feed.text}\n`;
      await store.writeText(path, `${text}- [ ] ${clean}\n`);
      return;
    }
    const item = feed.items.find((i) => i.key === key);
    if (!item) throw new Error(`"${key}" is not in ${name}`);
    const box = /^(\s*[-*+]\s+\[[ xX]\]\s*)/.exec(feed.text.split('\n')[item.line])[1];
    await store.writeText(path, replaceLine(feed.text, item.line, box + clean));
    await renameRefs(store, `${name}#${key}`, `${name}#${clean}`, clean);
    return;
  }

  const titleCol = feed.csv.header.includes('title') ? 'title' : 'name';
  const hasId = feed.csv.header.includes('id');
  if (key === null) {
    const row = Object.fromEntries(feed.csv.header.map((h) => [h, '']));
    row[titleCol] = clean;
    if (hasId) {
      const ids = feed.csv.rows.map((r) => r.id);
      const numeric = ids.length > 0 && ids.every((v) => /^\d+$/.test(v));
      row.id = numeric ? String(Math.max(...ids.map(Number)) + 1) : String(feed.csv.rows.length + 1);
    }
    feed.csv.rows.push(row);
    await writeCsvFeed(store, name, feed);
    return;
  }
  const item = feed.items.find((i) => i.key === key);
  if (!item) throw new Error(`"${key}" is not in ${name}`);
  feed.csv.rows[item.index][titleCol] = clean;
  await writeCsvFeed(store, name, feed);
  const newKey = hasId && (feed.csv.rows[item.index].id ?? '').trim() ? key : clean;
  await renameRefs(store, `${name}#${key}`, `${name}#${newKey}`, clean);
}

/** Marks an item done (a date) or not done (''). */
export async function setFeedItemDone(store, name, key, value) {
  const feed = await feedOrThrow(store, name);
  const item = feed.items.find((i) => i.key === key);
  if (!item) throw new Error(`"${key}" is not in ${name}`);
  if (feed.kind === 'md') {
    await store.writeText(`${FEEDS_DIR}/${name}`, setChecked(feed.text, item.line, Boolean(value)));
    return;
  }
  feed.csv.rows[item.index][feed.doneCol] = value;
  await writeCsvFeed(store, name, feed);
}

export async function deleteFeedItem(store, name, key) {
  const feed = await feedOrThrow(store, name);
  const item = feed.items.find((i) => i.key === key);
  if (!item) return;
  if (feed.kind === 'md') {
    await store.writeText(`${FEEDS_DIR}/${name}`, replaceLine(feed.text, item.line, null));
    return;
  }
  feed.csv.rows.splice(item.index, 1);
  await writeCsvFeed(store, name, feed);
}

/** Creates feeds/<name>.csv, optionally with items; returns the file name. */
export async function createFeed(store, name, items = []) {
  const n = String(name ?? '').trim();
  if (!n || n.startsWith('.') || /[/\\]/.test(n)) throw new Error(`Invalid list name "${n}"`);
  const file = /\.(csv|md)$/i.test(n) ? n : `${n}.csv`;
  if ((await store.readText(`${FEEDS_DIR}/${file}`)) !== null) throw new Error(`A list named "${file}" already exists`);
  const text = file.endsWith('.md')
    ? items.map((i) => `- [${i.done ? 'x' : ' '}] ${i.title}`).join('\n') + (items.length ? '\n' : '')
    : formatCsv(items.some((i) => i.pattern) ? ['id', 'title', 'pattern', 'done'] : ['id', 'title', 'done'],
      items.map((i, n) => ({ id: String(n + 1), title: i.title, pattern: i.pattern ?? '', done: i.done ?? '' })));
  await store.writeText(`${FEEDS_DIR}/${file}`, text);
  return file;
}

/** Finished tasks, newest first. */
export async function readHistory(store) {
  const { rows } = await readTable(store, DONE_FILE, DONE_COLUMNS);
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => (b.done || '').localeCompare(a.done || '') || b.i - a.i);
}

/** Deletes one finished row for good. `i` is its position in done.csv (from readHistory). */
export async function deleteHistoryRow(store, i) {
  const table = await readTable(store, DONE_FILE, DONE_COLUMNS);
  if (i < 0 || i >= table.rows.length) return;
  table.rows.splice(i, 1);
  await writeTable(store, DONE_FILE, table.header, table.rows);
}

const TITLE_NAMES = ['title', 'name', 'task', 'topic', 'question', 'item'];
const DONE_NAMES = ['done', 'completed'];

/** Items from a table (CSV or Excel): the title-like column, else the first. */
export function itemsFromTable(header, rows) {
  const names = header.map((h) => String(h ?? '').trim().toLowerCase());
  const ti = Math.max(0, names.findIndex((h) => TITLE_NAMES.includes(h)));
  const di = names.findIndex((h) => DONE_NAMES.includes(h));
  return rows
    .map((r) => ({ title: String(r[ti] ?? '').trim(), done: di >= 0 ? String(r[di] ?? '').trim() : '' }))
    .filter((i) => i.title);
}

/** Items from text or Markdown: one per line; list markers removed; ticked boxes are done. */
export function itemsFromText(text, today) {
  const items = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const box = /^[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(line);
    if (box) { if (box[2].trim()) items.push({ title: box[2].trim(), done: box[1] === ' ' ? '' : today }); continue; }
    const title = line.replace(/^([-*+]|\d+[.)])\s+/, '').trim();
    if (title) items.push({ title, done: '' });
  }
  return items;
}

/**
 * Contact birthdays/anniversaries → yearly repeating rows.
 * @param {{name: string, type: string, date: string}[]} events date "YYYY-MM-DD" or "--MM-DD"
 * @param {{title: string}[]} existing rows already in recurring.csv
 */
export function birthdayRows(events, existing) {
  const seen = new Set(existing.map((r) => String(r.title ?? '').toLowerCase()));
  const out = [];
  for (const e of events) {
    const m = /^(?:\d{4}|-)-(\d{2})-(\d{2})$/.exec(String(e.date ?? '').trim());
    if (!m || !e.name) continue;
    const title = `${e.name}'s ${e.type}`;
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    out.push({ title, yearly: `${m[1]}-${m[2]}`, size: 'small', important: 'true' });
  }
  return out;
}

/** Items from pattern notes: each note is a pattern, its checkboxes are the items. */
export function itemsFromNotes(notes, today) {
  return notes.flatMap((n) => parseChecklist(n.text).filter((c) => c.text)
    .map((c) => ({ title: c.text, done: c.checked ? today : '', pattern: n.title })));
}

/**
 * Deletes a whole list: its file, its open tasks (items, revisions, re-solves
 * and parts of split items), its finished history, and its rules.yaml entry.
 * With { dryRun: true } only counts what would go.
 * @returns {Promise<{items: number, open: number, finished: number}>}
 */
export async function deleteFeed(store, file, { dryRun = false } = {}) {
  const prefix = `${file}#`;
  const items = (await readFeed(store, file)).items.length;
  const tasks = await readTasks(store);
  const fromList = new Set(tasks.rows.filter((t) => (t.ref ?? '').startsWith(prefix)).map((t) => t.id));
  const gone = (t) => fromList.has(t.id) || (t.parent && fromList.has(t.parent));
  const open = tasks.rows.filter(gone).length;
  const done = await readTable(store, DONE_FILE, DONE_COLUMNS);
  const finished = done.rows.filter((r) => (r.ref ?? '').startsWith(prefix)).length;
  const counts = { items, open, finished };
  if (dryRun) return counts;

  if (open) { tasks.rows = tasks.rows.filter((t) => !gone(t)); await writeTasks(store, tasks); }
  if (finished) await writeTable(store, DONE_FILE, done.header, done.rows.filter((r) => !(r.ref ?? '').startsWith(prefix)));
  const rules = await store.readText('rules.yaml');
  if (rules !== null) {
    const next = removeFeedRule(rules, file);
    if (next !== rules) await store.writeText('rules.yaml', next);
  }
  await store.remove(`${FEEDS_DIR}/${file}`);
  return counts;
}

/**
 * Open tasks from `file` that its (new) settings would not create now:
 * feed items beyond per_day (newest go first; all if off Today), revisions
 * the method no longer makes, and re-solves of another method. Split parts
 * follow their parent. Returned in tasks.csv order.
 */
export function tasksOutOfStep(rows, rules, file) {
  const prefix = `${file}#`;
  const rule = feedRule(rules, file);
  const method = revisionMethod(rules, file);
  const out = new Set();
  const open = rows.filter((t) => t.status !== 'done' && (t.ref ?? '').startsWith(prefix));

  const feedTasks = open.filter((t) => t.source === 'feed')
    .map((t, i) => ({ t, i })).sort((a, b) => (a.t.created ?? '').localeCompare(b.t.created ?? '') || a.i - b.i);
  feedTasks.slice(rule.per_day).forEach(({ t }) => out.add(t.id));

  for (const t of open) {
    if (t.source === 'revise') {
      const round = Number(t.ref.slice(t.ref.lastIndexOf('@') + 1));
      if (method !== 'spaced' || round > rule.revise_after_days.length) out.add(t.id);
    } else if (t.source === 'practice') {
      if (t.ref.startsWith(`${prefix}~mix`) && method !== 'mix') out.add(t.id);
      if (t.ref.startsWith(`${prefix}~pattern`) && method !== 'pattern') out.add(t.id);
    }
  }
  return rows.filter((t) => out.has(t.id) || (t.parent && out.has(t.parent)));
}

/** Removes open tasks (and parts of them) without recording them as finished. */
export async function removeTasks(store, ids) {
  const gone = new Set(ids);
  const table = await readTasks(store);
  const before = table.rows.length;
  table.rows = table.rows.filter((t) => !gone.has(t.id) && !(t.parent && gone.has(t.parent)));
  if (table.rows.length !== before) await writeTasks(store, table);
  return before - table.rows.length;
}
