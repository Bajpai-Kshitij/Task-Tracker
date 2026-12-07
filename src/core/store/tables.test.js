import { describe, it, expect } from 'vitest';
import { createMemoryStore } from './memoryStore.js';
import { readTable, writeTable } from './tables.js';

describe('tables over a store', () => {
  it('reads a missing CSV as an empty table with the default header', async () => {
    const store = createMemoryStore();
    expect(await readTable(store, 'tasks.csv', ['id', 'title'])).toEqual({ header: ['id', 'title'], rows: [] });
  });

  it('adds missing default columns but keeps the user’s own columns and order', async () => {
    const store = createMemoryStore();
    await store.writeText('feeds/study.csv', 'title,my notes\nHeaps,"see ch. 6, 7"\n');
    const table = await readTable(store, 'feeds/study.csv', ['title', 'done']);
    expect(table.header).toEqual(['title', 'my notes', 'done']);
    expect(table.rows).toEqual([{ title: 'Heaps', 'my notes': 'see ch. 6, 7', done: '' }]);
  });

  it('writes a table back as CSV', async () => {
    const store = createMemoryStore();
    await writeTable(store, 'done.csv', ['id', 'title'], [{ id: 't-1', title: 'a, b' }]);
    expect(await store.readText('done.csv')).toBe('id,title\nt-1,"a, b"\n');
  });

  it('names the file when a CSV cannot be parsed', async () => {
    const store = createMemoryStore();
    await store.writeText('feeds/bad.csv', 'title\n"oops\n');
    await expect(readTable(store, 'feeds/bad.csv', ['title'])).rejects.toThrow(/feeds\/bad\.csv.*quote/);
  });
});
