import { describe, it, expect } from 'vitest';
import { listTree, createNote, readNote, saveNote, moveNote, deleteEntry, searchNotes, findByTitle, NOTES_DIR } from './notes.js';
import { storeWith } from '../testing/fixtures.js';

const files = {
  'notes/Websites.md': '# Websites\n- https://example.org\n',
  'notes/Lists/To watch.md': '- [ ] Film one\n- [x] Film two\n',
  'notes/Lists/Read later.md': 'Nothing yet',
  'notes/.hidden.md': 'x',
  'notes/image.png': 'binary',
};

describe('listTree', () => {
  it('lists folders first, then .md notes, skipping hidden and other files', async () => {
    const store = await storeWith(files);
    expect(await listTree(store)).toEqual([
      { name: 'Lists', path: 'Lists', isDir: true, children: [
        { name: 'Read later', path: 'Lists/Read later.md', isDir: false },
        { name: 'To watch', path: 'Lists/To watch.md', isDir: false },
      ] },
      { name: 'Websites', path: 'Websites.md', isDir: false },
    ]);
  });

  it('is empty when there is no notes folder', async () => {
    expect(await listTree(await storeWith({}))).toEqual([]);
  });
});

describe('creating and changing notes', () => {
  it('creates a note, adding .md and picking a free name', async () => {
    const store = await storeWith(files);
    expect(await createNote(store, 'Lists', 'Groceries', '- [ ] milk')).toBe('Lists/Groceries.md');
    expect(await createNote(store, 'Lists', 'To watch.md', 'pasted')).toBe('Lists/To watch (2).md');
    expect(await createNote(store, '', 'Questions')).toBe('Questions.md');
    expect(await readNote(store, 'Lists/To watch (2).md')).toBe('pasted');
    expect(await store.readText(`${NOTES_DIR}/Questions.md`)).toBe('');
  });

  it('creates a note inside a new folder', async () => {
    const store = await storeWith({});
    expect(await createNote(store, 'System Design/Caching', 'Basics', '# x')).toBe('System Design/Caching/Basics.md');
  });

  it('rejects unsafe or empty names', async () => {
    const store = await storeWith({});
    for (const bad of ['', '  ', 'a/b', '..', '.secret', 'a\\b']) {
      await expect(createNote(store, '', bad)).rejects.toThrow(/name/);
    }
    await expect(createNote(store, '../up', 'x')).rejects.toThrow(/path/);
  });

  it('saves, moves and deletes', async () => {
    const store = await storeWith(files);
    await saveNote(store, 'Websites.md', '# Sites\n');
    expect(await readNote(store, 'Websites.md')).toBe('# Sites\n');
    expect(await moveNote(store, 'Websites.md', 'Lists/Sites')).toBe('Lists/Sites.md');
    expect(await readNote(store, 'Lists/Sites.md')).toBe('# Sites\n');
    await expect(moveNote(store, 'Lists/Sites.md', 'Lists/To watch')).rejects.toThrow(/exists/);
    await deleteEntry(store, 'Lists/Sites.md');
    expect(await readNote(store, 'Lists/Sites.md')).toBeNull();
  });

  it('deletes only empty folders', async () => {
    const store = await storeWith(files);
    await expect(deleteEntry(store, 'Lists')).rejects.toThrow(/not empty/);
  });
});

describe('searchNotes', () => {
  it('finds words in names and text, ignoring case, with line numbers', async () => {
    const store = await storeWith(files);
    expect(await searchNotes(store, 'FILM')).toEqual([
      { path: 'Lists/To watch.md', name: 'To watch', nameMatch: false, lines: [{ line: 0, text: '- [ ] Film one' }, { line: 1, text: '- [x] Film two' }] },
    ]);
    expect((await searchNotes(store, 'read')).map((r) => [r.path, r.nameMatch])).toEqual([['Lists/Read later.md', true]]);
    expect(await searchNotes(store, '  ')).toEqual([]);
  });
});

describe('findByTitle (for [[links]])', () => {
  it('finds a note by its name anywhere, ignoring case', async () => {
    const tree = await listTree(await storeWith(files));
    expect(findByTitle(tree, 'to watch')).toBe('Lists/To watch.md');
    expect(findByTitle(tree, 'Lists/Read later')).toBe('Lists/Read later.md');
    expect(findByTitle(tree, 'nope')).toBeNull();
  });
});
