// Feeds: every .csv or .md file in feeds/ drips items into the task list.
//   CSV: a "title" (or "name") column; optional "id"; "done" (or "completed")
//        gets the date an item was finished.
//   MD:  each "- [ ] item" line is an item; it is ticked when finished.
// An item's key is its id, or its title when there is no id.
import { parseCsv, formatCsv } from '../csv.js';
import { parseChecklist, setChecked } from '../markdown.js';
import { weekday } from '../localDate.js';
import { feedRule } from '../rules/rules.js';
import { makeTask, parseRef } from '../tasks/taskFiles.js';

export const FEEDS_DIR = 'feeds';
const isFeedFile = (name) => /\.(csv|md)$/.test(name);

export async function listFeedFiles(store) {
  return (await store.list(FEEDS_DIR)).filter((e) => !e.isDir && isFeedFile(e.name)).map((e) => e.name);
}

/**
 * @returns {Promise<{kind: 'csv'|'md', text: string, items: {key, title, done, index}[], csv?: object, problems: string[]}>}
 */
export async function readFeed(store, name) {
  const path = `${FEEDS_DIR}/${name}`;
  const text = (await store.readText(path)) ?? '';
  const problems = [];
  const items = [];
  const seen = new Set();
  const add = (item, where) => {
    if (seen.has(item.key)) {
      problems.push(`${path} ${where}: "${item.key}" appears twice; give one an id column`);
      return;
    }
    seen.add(item.key);
    items.push(item);
  };

  if (name.endsWith('.md')) {
    // An item's pattern is the nearest heading above it.
    const lines = text.split(/\r?\n/);
    const headingAt = [];
    let heading = '';
    lines.forEach((l, i) => { const h = /^#{1,6}\s+(.*)$/.exec(l); if (h) heading = h[1].trim(); headingAt[i] = heading; });
    for (const [index, c] of parseChecklist(text).entries()) {
      if (c.text) add({ key: c.text, title: c.text, done: c.checked ? 'x' : '', index, line: c.line, pattern: headingAt[c.line] ?? '' }, `line ${c.line + 1}`);
    }
    return { kind: 'md', text, items, problems };
  }

  let csv;
  try { csv = parseCsv(text); } catch (e) { return { kind: 'csv', text, items, problems: [`${path}: ${e.message}`] }; }
  const titleCol = ['title', 'name'].find((c) => csv.header.includes(c));
  if (!titleCol) return { kind: 'csv', text, items, problems: [`${path}: needs a "title" column`] };
  const doneCol = ['done', 'completed'].find((c) => csv.header.includes(c)) ?? 'done';
  csv.rows.forEach((row, index) => {
    const title = (row[titleCol] ?? '').trim();
    if (!title) return;
    add({ key: (row.id ?? '').trim() || title, title, done: (row[doneCol] ?? '').trim(), index, pattern: (row.pattern ?? '').trim() }, `row ${index + 2}`);
  });
  return { kind: 'csv', text, items, csv, doneCol, problems };
}

/** How many items a feed has, and how many are finished (done or skipped). */
export async function feedProgress(store, name) {
  const { items } = await readFeed(store, name);
  return { file: name, done: items.filter((i) => i.done).length, total: items.length };
}

/** Records an item as finished (`value`: a date, or 'skipped'). MD items are ticked. Missing items are ignored. */
export async function markFeedDone(store, name, key, value) {
  const feed = await readFeed(store, name);
  const item = feed.items.find((i) => i.key === key);
  if (!item) return;
  const path = `${FEEDS_DIR}/${name}`;
  if (feed.kind === 'md') {
    await store.writeText(path, setChecked(feed.text, item.line, true));
    return;
  }
  const header = feed.csv.header.includes(feed.doneCol) ? feed.csv.header : [...feed.csv.header, feed.doneCol];
  feed.csv.rows[item.index][feed.doneCol] = value;
  await store.writeText(path, formatCsv(header, feed.csv.rows));
}

/**
 * Adds items from one feed until `per_day` of them are open, if today is one
 * of the feed's days. Mutates `table.rows`; returns the added rows.
 */
export async function topUpFeed(store, rules, name, ctx, problems) {
  const rule = feedRule(rules, name);
  if (rule.per_day === 0) return [];
  if (rule.days !== 'all' && !rule.days.includes(weekday(ctx.today))) return [];

  const openKeys = new Set(ctx.table.rows
    .filter((t) => t.source === 'feed' && t.ref.startsWith(`${name}#`))
    .map((t) => parseRef(t.ref).key));
  const need = rule.per_day - openKeys.size;
  if (need <= 0) return [];

  let feed = await readFeed(store, name);
  problems.push(...feed.problems);
  let picks = feed.items.filter((i) => !i.done && !openKeys.has(i.key));

  if (picks.length === 0 && feed.items.length > 0 && feed.items.every((i) => i.done) && rule.when_finished === 'restart') {
    if (feed.kind === 'md') {
      let text = feed.text;
      for (const i of feed.items) text = setChecked(text, i.line, false);
      await store.writeText(`${FEEDS_DIR}/${name}`, text);
      feed = await readFeed(store, name);
      picks = feed.items.filter((i) => !openKeys.has(i.key));
    } else {
      // Begin again with the item finished longest ago.
      picks = feed.items.filter((i) => !openKeys.has(i.key))
        .sort((a, b) => (a.done < b.done ? -1 : a.done > b.done ? 1 : a.index - b.index));
    }
  }

  const added = picks.slice(0, need).map((item) => makeTask({
    title: item.title, source: 'feed', ref: `${name}#${item.key}`,
    important: rule.important, size: rule.size ?? rules.size.default, minutes: rule.minutes ? String(rule.minutes) : '',
  }, ctx));
  ctx.table.rows.push(...added);
  return added;
}
