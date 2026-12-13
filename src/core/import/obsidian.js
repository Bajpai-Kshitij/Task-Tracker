// One-time import from the old Obsidian vault into a profile.
// Reads ONLY DailyTask/, Habits/Habit-Log.md, Habits/Habit-Stats.md,
// Listing/*.md and Remember/*.md. Nothing else in the vault is opened.
// planImport is a dry run (counts + warnings); applyImport writes.
import { parseCsv, formatCsv } from '../csv.js';
import { addDays, toLocalDate } from '../localDate.js';
import { newId } from '../ids.js';
import { readTable, writeTable } from '../store/tables.js';
import { DONE_COLUMNS, DONE_FILE, makeTask, readTasks, writeTasks } from '../tasks/taskFiles.js';
import { HABITS_FILE, LOG_FILE, readHabits } from '../habits/habits.js';
import { createNote } from '../notes/notes.js';

export const MARKER_FILE = '.obsidian-import.json';
const DAILY = 'DailyTask';
const SPECIAL = ['Completed_Tasks.csv', 'Recurring_Tasks.csv', 'Remember_Tasks.csv'];
const isDate = (s) => { try { addDays(s, 0); return true; } catch { return false; } };

/** CSV rows as plain cell arrays (header first), keeping cells past the header. */
function cells(text) {
  const { header, rows } = parseCsv(text ?? '');
  return [header, ...rows.map((r) => [...header.map((h) => r[h] ?? ''), ...(r._extra ?? [])])];
}

/** Old "task block" notes: a title line, then indented "key:: value" lines. */
function parseBlocks(text, { checkboxes }) {
  const items = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const meta = /^\s+([a-z]+)::\s*(.*)$/.exec(line);
    if (meta && items.length) { items[items.length - 1][meta[1]] = meta[2].trim(); continue; }
    const box = /^-\s\[([ xX])\]\s*(.*)$/.exec(line);
    if (box) { items.push({ title: box[2].trim(), checked: box[1] !== ' ' }); continue; }
    if (!checkboxes && line.trim() && !/^\s/.test(line) && !line.startsWith('#')) items.push({ title: line.trim(), checked: false });
  }
  return items.map((it) => {
    const emoji = /\s*✅\s*(\d{4}-\d{2}-\d{2})\s*$/.exec(it.title);
    return emoji ? { ...it, title: it.title.slice(0, emoji.index).trim(), doneOn: emoji[1] } : it;
  });
}

function tableRows(text, firstHeader) {
  const lines = String(text ?? '').split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim().startsWith('|') && l.split('|')[1]?.trim() === firstHeader);
  if (start < 0) return [];
  const rows = [];
  let i = start + 2;
  while (i < lines.length && lines[i].trim() === '') i++; // old archives have a blank line here
  for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim()));
  }
  return rows;
}

/** Dry run. @returns {Promise<{counts, warnings: string[], data}>} */
export async function planImport(vault, target) {
  const marker = await target.readText(MARKER_FILE);
  if (marker !== null) {
    let on = '';
    try { on = JSON.parse(marker).importedOn ?? ''; } catch { /* ignore */ }
    throw new Error(`This profile was already imported${on ? ` on ${on}` : ''}`);
  }
  const dailyFiles = (await vault.list(DAILY)).filter((e) => !e.isDir).map((e) => e.name);
  if (dailyFiles.length === 0) throw new Error('No DailyTask/ folder here. Choose the old Obsidian vault folder.');

  const warnings = [];
  const data = { tasks: [], paused: [], done: [], recurring: [], reminders: [], feeds: [], habits: [], marks: [], weekly: [], notes: [] };
  const read = (name) => vault.readText(`${DAILY}/${name}`);

  // Completed tasks (tolerates the old unquoted-comma rows).
  if (dailyFiles.includes('Completed_Tasks.csv')) {
    const [, ...rows] = cells(await read('Completed_Tasks.csv'));
    for (const raw of rows) {
      const c = [...raw];
      while (c.length && c[c.length - 1] === '') c.pop();
      if (c.length < 5) continue;
      data.done.push({ title: c.slice(1, -3).join(',').trim(), source: c[c.length - 3], created: c[c.length - 2], done: c[c.length - 1] });
    }
  }

  if (dailyFiles.includes('Today_Tasks.md')) {
    let skipped = 0;
    for (const t of parseBlocks(await read('Today_Tasks.md'), { checkboxes: true })) {
      if (t.source && t.source !== 'manual') { skipped++; continue; }
      const notes = t.id ? `Imported ${t.id}` : 'Imported';
      if (t.checked) data.done.push({ title: t.title, source: 'manual', created: t.created ?? '', done: t.doneOn ?? t.completed ?? t.created ?? '' });
      else data.tasks.push({ title: t.title, created: t.created ?? '', notes });
    }
    if (skipped) warnings.push(`Today_Tasks.md: ${skipped} task${skipped === 1 ? '' : 's'} from feeds/recurring/reminders skipped; they come back from their files`);
  }

  if (dailyFiles.includes('Paused or removed.md')) {
    for (const t of parseBlocks(await read('Paused or removed.md'), { checkboxes: false })) {
      data.paused.push({ title: t.title, created: t.created ?? '', notes: t.id ? `Imported ${t.id}` : 'Imported' });
    }
  }

  if (dailyFiles.includes('Recurring_Tasks.csv')) {
    for (const r of parseCsv((await read('Recurring_Tasks.csv')) ?? '').rows) {
      if (!(r.name ?? '').trim()) continue;
      data.recurring.push({ id: r.id ?? '', title: r.name.trim(), every: r.repeatAfterDays ?? '', end: r.end_date ?? '', last_done: r.last_completed ?? '' });
    }
  }

  if (dailyFiles.includes('Remember_Tasks.csv')) {
    for (const r of parseCsv((await read('Remember_Tasks.csv')) ?? '').rows) {
      const title = (r.title ?? r.name ?? '').trim();
      if (!title) continue;
      const on = (r.remindDate ?? '').trim();
      if (!isDate(on)) warnings.push(`Remember_Tasks.csv: "${title}" has no valid date (${on || 'empty'}); the daily run will report it`);
      data.reminders.push({ id: r.id ?? '', title, on, done: r.completed ?? '' });
    }
  }

  for (const name of dailyFiles.filter((n) => n.endsWith('.csv') && !SPECIAL.includes(n)).sort()) {
    if (/_old\.csv$/i.test(name)) { warnings.push(`Skipped ${name} (old copy)`); continue; }
    const [header, ...rows] = cells(await read(name));
    const h = header.map((x) => x.trim());
    const ti = h.findIndex((x) => x === 'name' || x === 'title');
    const di = h.findIndex((x) => x === 'completed' || x === 'done');
    const ii = h.indexOf('id');
    if (ti < 0) { warnings.push(`Skipped ${name}: no name or title column`); continue; }
    const items = rows.filter((c) => (c[ti] ?? '').trim())
      .map((c) => ({ id: ii >= 0 ? c[ii] : '', title: c[ti].trim(), done: di >= 0 ? (c[di] ?? '').trim() : '' }));
    data.feeds.push({ file: name, rows: items });
  }

  // Habits: current week marks, plus the weekly archive.
  const log = await vault.readText('Habits/Habit-Log.md');
  const created = new Map();
  if (log !== null) {
    const weekStartDate = /week_start:\s*(\S+)/.exec(log)?.[1];
    const naNotes = [];
    for (const c of tableRows(log, 'Habit')) {
      const name = c[0];
      if (!name) continue;
      created.set(name, weekStartDate);
      c.slice(1, 8).forEach((v, i) => {
        if (v.toLowerCase() === 'x' && weekStartDate && isDate(weekStartDate)) data.marks.push({ name, date: addDays(weekStartDate, i) });
      });
      const na = parseInt(c[8], 10) || 0;
      if (na > 0) naNotes.push(`${name}: ${na}`);
    }
    if (naNotes.length) warnings.push(`Habit-Log.md: N/A counts (${naNotes.join(', ')}) cannot be placed on days; skipped`);
  }
  const stats = await vault.readText('Habits/Habit-Stats.md');
  for (const c of tableRows(stats, 'Week Start')) {
    const [week, habit, completed, na, total, pct] = c;
    if (!habit || !isDate(week)) continue;
    data.weekly.push({ week_start: week, habit, completed, na, total_days: total, success_pct: (pct ?? '').replace('%', '') });
    if (!created.has(habit)) created.set(habit, null);
    const prev = created.get(habit);
    if (!prev || week < prev) created.set(habit, week);
  }
  const inLog = new Set(data.marks.map((m) => m.name).concat(tableRows(log, 'Habit').map((c) => c[0])));
  for (const [name, date] of created) data.habits.push({ name, created: date ?? '', archived: inLog.has(name) ? '' : 'true' });

  for (const folder of ['Listing', 'Remember']) {
    for (const e of await vault.list(folder)) {
      if (e.isDir || !e.name.endsWith('.md')) continue;
      data.notes.push({ folder, name: e.name, text: (await vault.readText(`${folder}/${e.name}`)) ?? '' });
    }
  }

  return {
    counts: {
      tasks: data.tasks.length, paused: data.paused.length, done: data.done.length,
      recurring: data.recurring.length, reminders: data.reminders.length,
      feeds: data.feeds.map((f) => ({ file: f.file, items: f.rows.length, done: f.rows.filter((r) => r.done).length })),
      habits: data.habits.length, habitMarks: data.marks.length, habitWeeks: data.weekly.length, notes: data.notes.length,
    },
    warnings: warnings.sort(),
    data,
  };
}

async function appendTable(store, path, columns, rows) {
  const table = await readTable(store, path, columns);
  table.rows.push(...rows);
  await writeTable(store, path, table.header, table.rows);
}

/** Writes a plan from planImport into the profile, adding to existing files. */
export async function applyImport(plan, target, rules, now = new Date(), random = Math.random) {
  const today = toLocalDate(now, rules.day.starts_at);
  const { data } = plan;

  const table = await readTasks(target);
  const add = (t, status) => {
    const row = makeTask({ title: t.title, source: 'manual', important: rules.importance.default, size: rules.size.default, notes: t.notes }, { today, table, random });
    row.status = status;
    if (t.created) row.created = t.created;
    table.rows.push(row);
  };
  data.tasks.forEach((t) => add(t, 'todo'));
  data.paused.forEach((t) => add(t, 'paused'));
  await writeTasks(target, table);

  const done = await readTable(target, DONE_FILE, DONE_COLUMNS);
  const taken = new Set(done.rows.map((r) => r.id));
  for (const d of data.done) {
    const id = newId('t', random, taken);
    taken.add(id);
    done.rows.push({ id, title: d.title, source: d.source, ref: '', created: d.created, done: d.done, outcome: 'done' });
  }
  await writeTable(target, DONE_FILE, done.header, done.rows);

  if (data.recurring.length) await appendTable(target, 'recurring.csv', ['id', 'title', 'every', 'end', 'last_done'], data.recurring);
  if (data.reminders.length) await appendTable(target, 'reminders.csv', ['id', 'title', 'on', 'done'], data.reminders);

  for (const f of data.feeds) {
    let path = `feeds/${f.file}`;
    for (let n = 2; (await target.readText(path)) !== null; n++) path = `feeds/${f.file.replace(/\.csv$/, '')} (${n}).csv`;
    await target.writeText(path, formatCsv(['id', 'title', 'done'], f.rows));
  }

  if (data.habits.length) {
    const habits = await readHabits(target);
    const ids = new Map(habits.rows.map((h) => [h.name.toLowerCase(), h.id]));
    const taken = new Set(habits.rows.map((h) => h.id));
    for (const h of data.habits) {
      if (ids.has(h.name.toLowerCase())) continue;
      const id = newId('h', random, taken);
      taken.add(id);
      ids.set(h.name.toLowerCase(), id);
      habits.rows.push({ id, name: h.name, days: '', created: h.created, archived: h.archived });
    }
    await writeTable(target, HABITS_FILE, habits.header, habits.rows);
    const log = await readTable(target, LOG_FILE, ['date', 'habit', 'status', 'reason']);
    for (const m of data.marks) {
      const habit = ids.get(m.name.toLowerCase());
      if (!log.rows.some((r) => r.date === m.date && r.habit === habit)) log.rows.push({ date: m.date, habit, status: 'done', reason: '' });
    }
    log.rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    await writeTable(target, LOG_FILE, log.header, log.rows);
  }
  if (data.weekly.length) {
    await appendTable(target, 'habits/imported_weekly.csv', ['week_start', 'habit', 'completed', 'na', 'total_days', 'success_pct'], data.weekly);
  }

  for (const n of data.notes) await createNote(target, n.folder, n.name, n.text);

  await target.writeText(MARKER_FILE, JSON.stringify({ importedOn: today, counts: plan.counts }, null, 2));
}
