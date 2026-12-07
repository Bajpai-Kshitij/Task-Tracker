import { checkPath } from './port.js';

/** In-memory store for tests. @returns {import('./port.js').Store} */
export function createMemoryStore() {
  const files = new Map();

  return {
    async readText(path) {
      checkPath(path);
      return files.has(path) ? files.get(path) : null;
    },

    async writeText(path, text) {
      checkPath(path);
      files.set(path, String(text));
    },

    async list(dir) {
      checkPath(dir, true);
      const prefix = dir === '' ? '' : `${dir}/`;
      const entries = new Map();
      for (const path of files.keys()) {
        if (!path.startsWith(prefix)) continue;
        const [name, ...rest] = path.slice(prefix.length).split('/');
        entries.set(name, entries.get(name) || rest.length > 0);
      }
      return [...entries].map(([name, isDir]) => ({ name, isDir }))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    async remove(path) {
      checkPath(path);
      files.delete(path);
    },

    async rename(from, to) {
      checkPath(from);
      checkPath(to);
      if (!files.has(from)) throw new Error(`Cannot rename: "${from}" does not exist`);
      if (files.has(to)) throw new Error(`Cannot rename: "${to}" already exists`);
      files.set(to, files.get(from));
      files.delete(from);
    },
  };
}
