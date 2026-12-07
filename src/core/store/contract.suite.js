// Every store adapter must pass this suite. That is what makes adapters
// swappable: core only relies on what is tested here.
import { describe, it, expect, beforeEach } from 'vitest';

/**
 * @param {string} name
 * @param {() => Promise<import('./port.js').Store>} makeStore fresh, empty store per test
 */
export function runStoreContract(name, makeStore) {
  describe(`${name} store contract`, () => {
    let store;
    beforeEach(async () => { store = await makeStore(); });

    it('returns null for a missing file', async () => {
      expect(await store.readText('tasks.csv')).toBeNull();
    });

    it('reads back what was written, byte for byte', async () => {
      const text = 'id,title\r\nt-1,"a, b"\n﻿x ✓\n';
      await store.writeText('tasks.csv', text);
      expect(await store.readText('tasks.csv')).toBe(text);
    });

    it('overwrites an existing file', async () => {
      await store.writeText('a.md', 'one');
      await store.writeText('a.md', 'two');
      expect(await store.readText('a.md')).toBe('two');
    });

    it('creates parent folders on write', async () => {
      await store.writeText('notes/Lists/To watch.md', '- [ ] x');
      expect(await store.readText('notes/Lists/To watch.md')).toBe('- [ ] x');
    });

    it('lists a folder sorted by name, marking folders, leaving no temp files', async () => {
      await store.writeText('feeds/study.csv', 'title\n');
      await store.writeText('feeds/java.md', '');
      await store.writeText('feeds/old/x.csv', '');
      expect(await store.list('feeds')).toEqual([
        { name: 'java.md', isDir: false },
        { name: 'old', isDir: true },
        { name: 'study.csv', isDir: false },
      ]);
    });

    it('lists the root with an empty path, and a missing folder as empty', async () => {
      await store.writeText('rules.yaml', '');
      expect(await store.list('')).toEqual([{ name: 'rules.yaml', isDir: false }]);
      expect(await store.list('nope')).toEqual([]);
    });

    it('removes files, and ignores removing a missing one', async () => {
      await store.writeText('a.csv', 'x');
      await store.remove('a.csv');
      expect(await store.readText('a.csv')).toBeNull();
      await expect(store.remove('a.csv')).resolves.toBeUndefined();
    });

    it('removes an empty folder', async () => {
      await store.writeText('d/x.md', '');
      await store.remove('d/x.md');
      await store.remove('d');
      expect(await store.list('')).toEqual([]);
    });

    it('refuses to remove a folder that still has files', async () => {
      await store.writeText('d/x.md', 'keep');
      await expect(store.remove('d')).rejects.toThrow(/not empty/);
      expect(await store.readText('d/x.md')).toBe('keep');
    });

    it('renames a file, creating the target folder', async () => {
      await store.writeText('notes/a.md', 'hi');
      await store.rename('notes/a.md', 'notes/old/b.md');
      expect(await store.readText('notes/a.md')).toBeNull();
      expect(await store.readText('notes/old/b.md')).toBe('hi');
    });

    it('refuses to rename over an existing file', async () => {
      await store.writeText('a.md', '1');
      await store.writeText('b.md', '2');
      await expect(store.rename('a.md', 'b.md')).rejects.toThrow(/exists/);
      expect(await store.readText('b.md')).toBe('2');
    });

    it('rejects paths that escape the folder or are malformed', async () => {
      for (const bad of ['../x.csv', 'a/../../x', '/abs.csv', 'a//b', 'a\\b', '']) {
        await expect(store.writeText(bad, 'x')).rejects.toThrow(/path/);
        await expect(store.readText(bad)).rejects.toThrow(/path/);
      }
    });
  });
}
