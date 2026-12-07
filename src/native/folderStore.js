// Store adapter for a folder the user picked on Android, through the native
// TaskFolder plugin (TaskFolderPlugin.java). Paths are checked here before
// they reach native code.
import { checkPath } from '../core/store/port.js';

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

function rethrow(e, path) {
  if (e && e.code === 'EXISTS') throw new Error(`Cannot rename: "${path}" already exists`);
  if (e && e.code === 'NOT_FOUND') throw new Error(`Cannot rename: "${path}" does not exist`);
  if (e && e.code === 'NOT_EMPTY') throw new Error(`Folder not empty: "${path}"`);
  throw e;
}

/**
 * @param {object} plugin the TaskFolder plugin (or a fake with the same calls)
 * @param {string} uri the tree uri returned by pickFolder
 * @returns {import('../core/store/port.js').Store}
 */
export function createFolderStore(plugin, uri) {
  if (!uri) throw new Error('No folder chosen');

  return {
    async readText(path) {
      const res = await plugin.readText({ uri, path: checkPath(path) });
      return res.exists ? res.text : null;
    },

    async writeText(path, text) {
      await plugin.writeText({ uri, path: checkPath(path), text: String(text) });
    },

    async list(dir) {
      const res = await plugin.list({ uri, path: checkPath(dir, true) });
      return res.entries.map(({ name, isDir }) => ({ name, isDir: !!isDir })).sort(byName);
    },

    async remove(path) {
      try { await plugin.remove({ uri, path: checkPath(path) }); } catch (e) { rethrow(e, path); }
    },

    async rename(from, to) {
      try { await plugin.rename({ uri, from: checkPath(from), to: checkPath(to) }); } catch (e) {
        rethrow(e, e && e.code === 'NOT_FOUND' ? from : to);
      }
    },
  };
}
