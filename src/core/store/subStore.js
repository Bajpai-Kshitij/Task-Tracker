import { checkPath } from './port.js';

/** A store limited to one sub-folder, e.g. a profile ('personal', 'work'). */
export function subStore(store, folder) {
  checkPath(folder);
  const inner = (path, allowRoot = false) => {
    checkPath(path, allowRoot);
    return path === '' ? folder : `${folder}/${path}`;
  };
  return {
    readText: async (path) => store.readText(inner(path)),
    writeText: async (path, text) => store.writeText(inner(path), text),
    list: async (dir) => store.list(inner(dir, true)),
    remove: async (path) => store.remove(inner(path)),
    rename: async (from, to) => store.rename(inner(from), inner(to)),
  };
}
