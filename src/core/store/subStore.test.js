import { describe, it, expect } from 'vitest';
import { runStoreContract } from './contract.suite.js';
import { createMemoryStore } from './memoryStore.js';
import { subStore } from './subStore.js';

runStoreContract('sub-folder', async () => subStore(createMemoryStore(), 'personal'));

describe('subStore', () => {
  it('reads and writes inside its folder only', async () => {
    const root = createMemoryStore();
    const work = subStore(root, 'work');
    await work.writeText('tasks.csv', 'x');
    expect(await root.readText('work/tasks.csv')).toBe('x');
    expect(await root.list('')).toEqual([{ name: 'work', isDir: true }]);
  });

  it('rejects an unsafe folder name', () => {
    expect(() => subStore(createMemoryStore(), '../x')).toThrow(/path/);
  });
});
