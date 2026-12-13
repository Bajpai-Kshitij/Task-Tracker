// Notes: plain .md files in <profile>/notes/, in any folders, like an
// Obsidian vault. Paths here are relative to notes/.
import { checkPath } from '../store/port.js';

export const NOTES_DIR = 'notes';

const full = (path) => checkPath(path === '' ? NOTES_DIR : `${NOTES_DIR}/${path}`, false);
const join = (folder, name) => (folder ? `${folder}/${name}` : name);
const isNote = (name) => /\.md$/i.test(name);
const title = (name) => name.replace(/\.md$/i, '');
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });

/**
 * @returns {Promise<{name: string, path: string, isDir: boolean, children?: object[]}[]>}
 *   folders first, then notes; hidden entries and non-.md files are left out
 */
export async function listTree(store, folder = '') {
  const entries = (await store.list(folder ? full(folder) : NOTES_DIR)).filter((e) => !e.name.startsWith('.'));
  const dirs = [];
  const notes = [];
  for (const e of entries) {
    const path = join(folder, e.name);
    if (e.isDir) dirs.push({ name: e.name, path, isDir: true, children: await listTree(store, path) });
    else if (isNote(e.name)) notes.push({ name: title(e.name), path, isDir: false });
  }
  return [...dirs.sort(byName), ...notes.sort(byName)];
}

function cleanName(name) {
  const n = String(name ?? '').trim();
  if (!n || n.startsWith('.') || /[/\\]/.test(n)) throw new Error(`Invalid note name "${n}": no slashes, and not starting with "."`);
  return isNote(n) ? n : `${n}.md`;
}

export const readNote = (store, path) => store.readText(full(path));
export const saveNote = (store, path, text) => store.writeText(full(path), text);

/** Creates a note; if the name is taken, adds " (2)", " (3)" … Returns its path. */
export async function createNote(store, folder, name, text = '') {
  if (folder) full(folder);
  const file = cleanName(name);
  let path = join(folder, file);
  for (let n = 2; (await store.readText(full(path))) !== null; n++) {
    path = join(folder, `${title(file)} (${n}).md`);
  }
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
    if (node.name.toLowerCase() === t || title(node.path).toLowerCase() === t) return node.path;
  }
  return null;
}
