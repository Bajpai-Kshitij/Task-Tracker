import { describe, it, expect } from 'vitest';
import { listTree, createNote, readNote, saveNote, moveNote, deleteEntry, searchNotes, findByTitle, migrateProfileNotes, NOTES_DIR } from './notes.js';
import { storeWith } from '../testing/fixtures.js';

const files = {
  'notes/Websites.md': '# Websites\n- https://example.org\n',
  'notes/Lists/To watch.md': '- [ ] Film one\n- [x] Film two\n',
  'notes/Lists/Read later.md': 'Nothing yet',
  'notes/.hidden.md': 'x',
  'notes/image.png': 'binary',
};

describe('listTree', () => {
  it('lists folders first, then files (notes without .md), skipping hidden ones', async () => {
    const store = await storeWith(files);
    expect(await listTree(store)).toEqual([
      { name: 'Lists', path: 'Lists', isDir: true, children: [
        { name: 'Read later', path: 'Lists/Read later.md', isDir: false, kind: 'note' },
        { name: 'To watch', path: 'Lists/To watch.md', isDir: false, kind: 'note' },
      ] },
      { name: 'image.png', path: 'image.png', isDir: false, kind: 'other' },
      { name: 'Websites', path: 'Websites.md', isDir: false, kind: 'note' },
    ]);
  });

  it('tells notes, tables, PDFs and spreadsheets apart', async () => {
    const store = await storeWith({ 'notes/a.csv': '', 'notes/b.pdf': '', 'notes/c.xlsx': '', 'notes/d.txt': '' });
    expect((await listTree(store)).map((n) => [n.name, n.kind])).toEqual([
      ['a.csv', 'table'], ['b.pdf', 'pdf'], ['c.xlsx', 'sheet'], ['d.txt', 'text'],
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

describe('pasting other text files', () => {
  it('keeps a given extension, otherwise adds .md', async () => {
    const store = await storeWith({});
    expect(await createNote(store, '', 'data.csv', 'a,b\n', { keepExtension: true })).toBe('data.csv');
    expect(await createNote(store, '', 'plain', 'x', { keepExtension: true })).toBe('plain.md');
    expect(await store.readText('notes/data.csv')).toBe('a,b\n');
  });
});

describe('migrateProfileNotes (notes move out of profiles)', () => {
  it('moves <profile>/notes/** into notes/<Label>/**, renaming clashes, and removes the old folders', async () => {
    const store = await storeWith({
      'personal/notes/Listing/To watch.md': 'a',
      'personal/notes/Remember/Q.md': 'b',
      'personal/tasks.csv': 'keep',
      'notes/Personal/Listing/To watch.md': 'already there',
    });
    expect(await migrateProfileNotes(store, 'personal', 'Personal')).toBe(2);
    expect(await store.readText('notes/Personal/Listing/To watch (2).md')).toBe('a');
    expect(await store.readText('notes/Personal/Remember/Q.md')).toBe('b');
    expect(await store.list('personal')).toEqual([{ name: 'tasks.csv', isDir: false }]);
    expect(await migrateProfileNotes(store, 'personal', 'Personal')).toBe(0);
  });
});

describe('folders', () => {
  it('creates an empty folder that shows in the tree, and deletes it again', async () => {
    const { createFolder, deleteFolder } = await import('./notes.js');
    const store = await storeWith({});
    expect(await createFolder(store, 'Work', 'Meetings')).toBe('Work/Meetings');
    expect(await listTree(store)).toEqual([
      { name: 'Work', path: 'Work', isDir: true, children: [{ name: 'Meetings', path: 'Work/Meetings', isDir: true, children: [] }] },
    ]);
    await expect(createFolder(store, '', 'a/b')).rejects.toThrow(/name/);
    await deleteFolder(store, 'Work/Meetings');
    expect(JSON.stringify(await listTree(store))).not.toContain('Meetings');
  });

  it('refuses to delete a folder with notes in it', async () => {
    const { deleteFolder } = await import('./notes.js');
    const store = await storeWith({ 'notes/A/x.md': '' });
    await expect(deleteFolder(store, 'A')).rejects.toThrow(/not empty/);
  });
});

describe('findNoteFuzzy (links from practice tasks)', () => {
  it('matches exactly, else by containing words, preferring the shortest', async () => {
    const { findNoteFuzzy } = await import('./notes.js');
    const tree = await listTree(await storeWith({
      'notes/Personal/DSA/Sliding Window Pattern.md': '', 'notes/Personal/DSA/Heap.md': '',
      'notes/Personal/DSA/Graph Traversal (BFS & DFS).md': '', 'notes/Heap notes old.md': '',
    }));
    expect(findNoteFuzzy(tree, 'Heap')).toBe('Personal/DSA/Heap.md');
    expect(findNoteFuzzy(tree, 'sliding window')).toBe('Personal/DSA/Sliding Window Pattern.md');
    expect(findNoteFuzzy(tree, 'Graph traversal')).toBe('Personal/DSA/Graph Traversal (BFS & DFS).md');
    expect(findNoteFuzzy(tree, 'Tries')).toBeNull();
  });
});
