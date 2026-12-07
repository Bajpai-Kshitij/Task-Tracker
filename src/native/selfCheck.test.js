import { describe, it, expect } from 'vitest';
import { createMemoryStore } from '../core/store/memoryStore.js';
import { selfCheck, CHECK_DIR } from './selfCheck.js';

describe('selfCheck', () => {
  it('passes every step on a working store and leaves nothing behind', async () => {
    const store = createMemoryStore();
    await store.writeText('tasks.csv', 'id,title\n');
    const results = await selfCheck(store);
    expect(results.length).toBeGreaterThan(5);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(await store.list('')).toEqual([{ name: 'tasks.csv', isDir: false }]);
    expect(await store.readText('tasks.csv')).toBe('id,title\n');
  });

  it('reports the failing step with its error, then still cleans up', async () => {
    const store = createMemoryStore();
    const broken = { ...store, rename: async () => { throw new Error('rename unsupported'); } };
    const results = await selfCheck(broken);
    const failed = results.filter((r) => !r.ok);
    expect(failed.map((r) => r.step)).toContain('rename into a new folder');
    expect(failed[0].error).toMatch(/rename unsupported/);
    expect(await store.list(CHECK_DIR)).toEqual([]);
  });
});
