// Notes: files in TaskTracker/notes/, in any folders, like an Obsidian vault.
// Profile notes live in notes/Personal/ and notes/Work/; anything else is
// shared. .md files are notes; other files (CSV, PDF, Excel…) are kept too.
// Paths here are relative to notes/.
import { checkPath } from '../store/port.js';

export const NOTES_DIR = 'notes';

const full = (path) => checkPath(path === '' ? NOTES_DIR : `${NOTES_DIR}/${path}`, false);
const join = (folder, name) => (folder ? `${folder}/${name}` : name);
const isNote = (name) => /\.md$/i.test(name);
const title = (name) => name.replace(/\.md$/i, '');
const ext = (name) => (/\.([A-Za-z0-9]{1,6})$/.exec(name)?.[1] ?? '').toLowerCase();

/** 'note' | 'table' | 'pdf' | 'sheet' | 'text' | 'other' */
export function fileKind(name) {
  const e = ext(name);
  if (e === 'md') return 'note';
  if (['csv', 'tsv'].includes(e)) return 'table';
  if (e === 'pdf') return 'pdf';
  if (['xls', 'xlsx', 'ods'].includes(e)) return 'sheet';
  if (['txt', 'json', 'log', 'yaml', 'yml'].includes(e)) return 'text';
  return 'other';
}
const isText = (kind) => ['note', 'table', 'text'].includes(kind);
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });

/**
 * @returns {Promise<{name: string, path: string, isDir: boolean, kind?: string, children?: object[]}[]>}
 *   folders first, then files; hidden entries are left out; notes lose ".md"
 */
export async function listTree(store, folder = '') {
  const entries = (await store.list(folder ? full(folder) : NOTES_DIR)).filter((e) => !e.name.startsWith('.'));
  const dirs = [];
  const notes = [];
  for (const e of entries) {
    const path = join(folder, e.name);
    if (e.isDir) dirs.push({ name: e.name, path, isDir: true, children: await listTree(store, path) });
    else notes.push({ name: isNote(e.name) ? title(e.name) : e.name, path, isDir: false, kind: fileKind(e.name) });
  }
  return [...dirs.sort(byName), ...notes.sort(byName)];
}

function cleanName(name, keepExtension = false) {
  const n = String(name ?? '').trim();
  if (!n || n.startsWith('.') || /[/\\]/.test(n)) throw new Error(`Invalid note name "${n}": no slashes, and not starting with "."`);
  if (isNote(n) || (keepExtension && ext(n))) return n;
  return `${n}.md`;
}

/** "a.csv" → "a (2).csv" */
const numbered = (file, n) => { const e = ext(file); return e ? `${file.slice(0, -(e.length + 1))} (${n}).${file.slice(-e.length)}` : `${file} (${n})`; };

export const readNote = (store, path) => store.readText(full(path));
export const saveNote = (store, path, text) => store.writeText(full(path), text);

/**
 * Creates a note; if the name is taken, adds " (2)", " (3)" … Returns its path.
 * keepExtension: keep a pasted file's own extension (e.g. .csv) instead of .md.
 */
export async function createNote(store, folder, name, text = '', { keepExtension = false } = {}) {
  if (folder) full(folder);
  const file = cleanName(name, keepExtension);
  let path = join(folder, file);
  for (let n = 2; (await store.readText(full(path))) !== null; n++) path = join(folder, numbered(file, n));
  await store.writeText(full(path), text);
  return path;
}

/** Moves or renames a note; `to` may leave out ".md". Fails if `to` exists. */
export async function moveNote(store, from, to) {
  const target = to.includes('/') ? join(to.slice(0, to.lastIndexOf('/')), cleanName(to.slice(to.lastIndexOf('/') + 1))) : cleanName(to);
  await store.rename(full(from), full(target));
  return target;
}

/** Deletes a note, or a folder if it is empty. */
export const deleteEntry = (store, path) => store.remove(full(path));

/** Case-insensitive search of note names and lines (up to 5 lines a note). */
export async function searchNotes(store, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const results = [];
  const walk = async (nodes) => {
    for (const node of nodes) {
      if (node.isDir) { await walk(node.children); continue; }
      if (!isText(node.kind)) {
        if (node.name.toLowerCase().includes(q)) results.push({ path: node.path, name: node.name, nameMatch: true, lines: [] });
        continue;
      }
      const text = (await readNote(store, node.path)) ?? '';
      const lines = [];
      text.split(/\r?\n/).forEach((line, i) => {
        if (lines.length < 5 && line.toLowerCase().includes(q)) lines.push({ line: i, text: line });
      });
      const nameMatch = node.name.toLowerCase().includes(q);
      if (nameMatch || lines.length) results.push({ path: node.path, name: node.name, nameMatch, lines });
    }
  };
  await walk(await listTree(store));
  return results;
}

/** Path of the note a [[link]] points to: by name anywhere, or by path. */
export function findByTitle(tree, target) {
  const t = title(String(target ?? '').trim()).toLowerCase();
  const stack = [...tree];
  while (stack.length) {
    const node = stack.shift();
    if (node.isDir) { stack.push(...node.children); continue; }
    if (node.kind !== 'note') continue;
    if (node.name.toLowerCase() === t || title(node.path).toLowerCase() === t) return node.path;
  }
  return null;
}

/**
 * Moves an old profile notes folder (<profile>/notes/**) into notes/<label>/**.
 * Clashing names get " (2)". Returns how many files moved; 0 once done.
 */
export async function migrateProfileNotes(store, profile, label) {
  const source = `${profile}/${NOTES_DIR}`;
  const files = [];
  const dirs = [];
  const walk = async (dir) => {
    for (const e of await store.list(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDir) { dirs.push(p); await walk(p); } else files.push(p.slice(source.length + 1));
    }
  };
  await walk(source);
  for (const rel of files) {
    const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    const file = rel.slice(rel.lastIndexOf('/') + 1);
    let target = join(label, join(folder, file));
    for (let n = 2; (await store.readText(full(target))) !== null; n++) target = join(label, join(folder, numbered(file, n)));
    await store.rename(`${source}/${rel}`, full(target));
  }
  for (const d of dirs.reverse()) await store.remove(d);
  if (files.length || dirs.length) await store.remove(source);
  return files.length;
}

const KEEP = '.keep';

/** Creates an empty folder (holding a hidden .keep file). Returns its path. */
export async function createFolder(store, parent, name) {
  const n = String(name ?? '').trim();
  if (!n || n.startsWith('.') || /[/\\]/.test(n)) throw new Error(`Invalid folder name "${n}": no slashes, and not starting with "."`);
  const path = join(parent, n);
  await store.writeText(full(join(path, KEEP)), '');
  return path;
}

/** Deletes a folder if it holds nothing but its .keep file. */
export async function deleteFolder(store, path) {
  const entries = await store.list(full(path));
  if (entries.some((e) => e.name !== KEEP)) throw new Error(`Folder not empty: "${path}"`);
  await store.remove(full(join(path, KEEP)));
  await store.remove(full(path));
}

const words = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A note for a pattern name: exact title first, else the shortest title containing it. */
export function findNoteFuzzy(tree, name) {
  const want = words(name);
  if (!want) return null;
  const notes = [];
  const walk = (nodes) => nodes.forEach((n) => (n.isDir ? walk(n.children) : n.kind === 'note' && notes.push(n)));
  walk(tree);
  const exact = notes.find((n) => words(n.name) === want);
  if (exact) return exact.path;
  const near = notes.filter((n) => ` ${words(n.name)} `.includes(` ${want} `)).sort((a, b) => a.name.length - b.name.length);
  return near[0]?.path ?? null;
}
