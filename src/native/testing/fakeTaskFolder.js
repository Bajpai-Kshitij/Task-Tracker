// A stand-in for the native TaskFolder plugin, with the same call shapes and
// error codes as TaskFolderPlugin.java. Lets folderStore.js run the store
// contract suite on a computer. Folders are explicit here, like on Android.

const err = (code, message) => Object.assign(new Error(message), { code });

export function createFakeTaskFolder() {
  const nodes = new Map([['', { dir: true }]]); // path -> {dir, text}
  const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const mkdirs = (dir) => {
    if (dir === '' || nodes.has(dir)) return;
    mkdirs(parentOf(dir));
    nodes.set(dir, { dir: true });
  };
  const children = (dir) => [...nodes.keys()].filter((p) => p !== '' && parentOf(p) === dir);

  return {
    async readText({ path }) {
      const n = nodes.get(path);
      return n && !n.dir ? { exists: true, text: n.text } : { exists: false };
    },
    async writeText({ path, text }) {
      mkdirs(parentOf(path));
      nodes.set(path, { dir: false, text });
      return {};
    },
    async list({ path }) {
      const n = nodes.get(path);
      if (!n || !n.dir) return { entries: [] };
      // Native order is not sorted; reverse to prove the adapter sorts.
      return { entries: children(path).reverse().map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1), isDir: nodes.get(p).dir })) };
    },
    async remove({ path }) {
      const n = nodes.get(path);
      if (!n) return {};
      if (n.dir && children(path).length > 0) throw err('NOT_EMPTY', `Folder not empty: ${path}`);
      nodes.delete(path);
      return {};
    },
    async rename({ from, to }) {
      const n = nodes.get(from);
      if (!n || n.dir) throw err('NOT_FOUND', `Not found: ${from}`);
      if (nodes.has(to)) throw err('EXISTS', `Already exists: ${to}`);
      mkdirs(parentOf(to));
      nodes.set(to, n);
      nodes.delete(from);
      return {};
    },
  };
}
