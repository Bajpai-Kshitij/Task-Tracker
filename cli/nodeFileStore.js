// Store adapter on the local file system, for the CLI and tests.
import { mkdir, readFile, readdir, rename, unlink, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { checkPath } from '../src/core/store/port.js';

const missing = (e) => e && e.code === 'ENOENT';

/** @param {string} root absolute folder @returns {import('../src/core/store/port.js').Store} */
export function createNodeFileStore(root) {
  const full = (path, allowRoot) => join(root, checkPath(path, allowRoot));
  const exists = (p) => access(p).then(() => true, () => false);

  return {
    async readText(path) {
      try { return await readFile(full(path), 'utf8'); } catch (e) { if (missing(e)) return null; throw e; }
    },

    async writeText(path, text) {
      const target = full(path);
      await mkdir(dirname(target), { recursive: true });
      const temp = `${target}.tmp-${randomBytes(4).toString('hex')}`;
      await writeFile(temp, String(text), 'utf8');
      await rename(temp, target); // atomic on the same file system
    },

    async list(dir) {
      try {
        const entries = await readdir(full(dir, true), { withFileTypes: true });
        return entries.map((e) => ({ name: e.name, isDir: e.isDirectory() }))
          .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      } catch (e) { if (missing(e)) return []; throw e; }
    },

    async remove(path) {
      try { await unlink(full(path)); } catch (e) { if (!missing(e)) throw e; }
    },

    async rename(from, to) {
      const src = full(from);
      const dst = full(to);
      if (await exists(dst)) throw new Error(`Cannot rename: "${to}" already exists`);
      await mkdir(dirname(dst), { recursive: true });
      await rename(src, dst);
    },
  };
}
