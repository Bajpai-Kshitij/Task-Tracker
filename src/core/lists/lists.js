// Editing the hand-kept lists from the app: reminders.csv, recurring.csv and
// the feed files. The files stay readable; titles are keys, so when a title
// changes the open task that came from it is renamed too.
import { formatCsv } from '../csv.js';
import { setChecked } from '../markdown.js';
import { readTable, writeTable } from '../store/tables.js';
import { DONE_COLUMNS, DONE_FILE, readTasks, writeTasks } from '../tasks/taskFiles.js';
import { checkRecurring, checkReminder, RECURRING_FILE, REMINDERS_FILE } from '../sources.js';
import { FEEDS_DIR, readFeed } from '../feeds/feeds.js';

const KINDS = {
  reminders: { path: REMINDERS_FILE, columns: ['title', 'on', 'important', 'done'], check: checkReminder },
  recurring: { path: RECURRING_FILE, columns: ['title', 'every', 'days', 'end', 'important', 'size', 'last_done'], check: checkRecurring },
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

/** Creates feeds/<name>.csv; returns the file name. */
export async function createFeed(store, name) {
  const n = String(name ?? '').trim();
  if (!n || n.startsWith('.') || /[/\\]/.test(n)) throw new Error(`Invalid list name "${n}"`);
  const file = /\.(csv|md)$/i.test(n) ? n : `${n}.csv`;
  if ((await store.readText(`${FEEDS_DIR}/${file}`)) !== null) throw new Error(`A list named "${file}" already exists`);
  await store.writeText(`${FEEDS_DIR}/${file}`, file.endsWith('.md') ? '' : 'id,title,done\n');
  return file;
}

/** Finished tasks, newest first. */
export async function readHistory(store) {
  const { rows } = await readTable(store, DONE_FILE, DONE_COLUMNS);
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => (b.done || '').localeCompare(a.done || '') || b.i - a.i);
}
