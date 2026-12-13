import { useCallback, useEffect, useState } from 'react';
import { createNote, deleteEntry, findByTitle, listTree, moveNote, readNote, saveNote, searchNotes } from '../../core/notes/notes.js';
import { setChecked } from '../../core/markdown.js';
import { TaskFolder } from '../../native/taskFolder.js';
import { MarkdownView } from '../components/MarkdownView.jsx';

const SAMSUNG_NOTES = 'com.samsung.android.app.notes';
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const findFolder = (tree, path) => {
  if (!path) return tree;
  for (const seg of path.split('/')) {
    const next = tree.find((n) => n.isDir && n.name === seg);
    if (!next) return [];
    tree = next.children;
  }
  return tree;
};

export function Notes({ data, error: loadError }) {
  const [tree, setTree] = useState(null);
  const [folder, setFolder] = useState('');
  const [note, setNote] = useState(null); // {path, text}
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null); // {kind: 'new'|'folder'|'paste'|'move', ...}
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const store = data?.store;

  const reload = useCallback(async () => {
    if (!store) return;
    try { setTree(await listTree(store)); } catch (e) { setError(e.message); }
  }, [store]);
  useEffect(() => { reload(); }, [reload]);

  const run = async (fn) => {
    try { const r = await fn(); setError(''); await reload(); return r ?? true; } catch (e) { setError(e.message); return false; }
  };
  const open = async (path) => {
    const text = await readNote(store, path);
    if (text === null) { setError(`Note not found: ${path}`); return; }
    setNote({ path, text }); setEditing(null); setResults(null); setFolder(parentOf(path));
  };

  if (!store || !tree) return loadError ? <p className="error">{loadError}</p> : <p>Loading…</p>;

  const toolbar = (
    <div className="chips">
      <button onClick={() => setForm({ kind: 'new', name: '' })}>New note</button>
      <button onClick={() => setForm({ kind: 'folder', name: '', first: '' })}>New folder</button>
      <button onClick={() => setForm({ kind: 'paste', name: '', text: '' })}>Paste a file</button>
      <button onClick={() => run(async () => {
        try {
          const file = await TaskFolder.pickTextFile();
          const path = await createNote(store, folder, file.name, file.text);
          await open(path);
        } catch (e) { if (e.code !== 'CANCELLED') throw e; }
      })}>Import .md</button>
      <button onClick={() => run(() => TaskFolder.openApp({ package: SAMSUNG_NOTES }))}>Samsung Notes</button>
    </div>
  );

  const forms = form && (
    <div className="dialog">
      {form.kind === 'folder' && <input placeholder="Folder name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
      {form.kind !== 'move' && <input placeholder={form.kind === 'folder' ? 'First note name' : 'Note name'} value={form.kind === 'folder' ? form.first : form.name}
        onChange={(e) => setForm({ ...form, [form.kind === 'folder' ? 'first' : 'name']: e.target.value })} />}
      {form.kind === 'move' && <input value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />}
      {form.kind === 'paste' && <textarea rows={8} placeholder="Paste the whole .md file here" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />}
      <p className="muted">{form.kind === 'move' ? 'New name, or folder/name to move it.' : `In: notes/${folder}`}</p>
      <div className="chips">
        <button className="primary" onClick={async () => {
          let path;
          if (form.kind === 'move') path = await run(() => moveNote(store, note.path, form.to));
          else if (form.kind === 'folder') path = await run(() => createNote(store, folder ? `${folder}/${form.name.trim()}` : form.name.trim(), form.first || 'Untitled', ''));
          else path = await run(() => createNote(store, folder, form.name, form.kind === 'paste' ? form.text : ''));
          if (path) { setForm(null); await open(path); if (form.kind === 'new') setEditing(''); }
        }}>Save</button>
        <button onClick={() => setForm(null)}>Cancel</button>
      </div>
    </div>
  );

  if (note) {
    return (
      <section>
        {(error || loadError) && <p className="error">{error || loadError}</p>}
        <div className="chips">
          <button onClick={() => { setNote(null); setEditing(null); }}>← {folder || 'notes'}</button>
          {editing === null
            ? <button onClick={() => setEditing(note.text)}>Edit</button>
            : <button className="primary" onClick={async () => { if (await run(() => saveNote(store, note.path, editing))) { setNote({ ...note, text: editing }); setEditing(null); } }}>Save</button>}
          {editing !== null && <button onClick={() => setEditing(null)}>Cancel</button>}
          <button onClick={() => setForm({ kind: 'move', to: note.path.replace(/\.md$/, '') })}>Rename / move</button>
          <button className="danger" onClick={async () => { if (window.confirm(`Delete ${note.path}?`) && await run(() => deleteEntry(store, note.path))) setNote(null); }}>Delete</button>
        </div>
        {forms}
        <h2>{note.path.split('/').pop().replace(/\.md$/, '')}</h2>
        {editing !== null
          ? <textarea className="editor" value={editing} onChange={(e) => setEditing(e.target.value)} />
          : <MarkdownView text={note.text}
              onToggle={async (line, checked) => {
                const text = setChecked(note.text, line, checked);
                if (await run(() => saveNote(store, note.path, text))) setNote({ ...note, text });
              }}
              onWiki={(target) => { const path = findByTitle(tree, target); if (path) open(path); else setError(`No note called "${target}"`); }} />}
      </section>
    );
  }

  const here = findFolder(tree, folder);
  return (
    <section>
      {(error || loadError) && <p className="error">{error || loadError}</p>}
      <input className="search" placeholder="Search notes" value={query}
        onChange={async (e) => { setQuery(e.target.value); setResults(e.target.value.trim() ? await searchNotes(store, e.target.value) : null); }} />
      {results ? (
        <ul className="list">
          {results.length === 0 && <li className="muted">No matches.</li>}
          {results.map((r) => (
            <li key={r.path} onClick={() => open(r.path)}>
              <b>{r.path.replace(/\.md$/, '')}</b>
              {r.lines.map((l) => <div key={l.line} className="muted">{l.line + 1}: {l.text}</div>)}
            </li>
          ))}
        </ul>
      ) : (
        <>
          {toolbar}
          {forms}
          <p className="muted">notes/{folder}</p>
          <ul className="list">
            {folder && <li onClick={() => setFolder(parentOf(folder))}>📁 ..</li>}
            {here.map((n) => (
              <li key={n.path} onClick={() => (n.isDir ? setFolder(n.path) : open(n.path))}>{n.isDir ? '📁' : '📄'} {n.name}</li>
            ))}
            {here.length === 0 && (
              <li className="muted" onClick={() => folder && run(() => deleteEntry(store, folder)).then((ok) => ok && setFolder(parentOf(folder)))}>
                Empty.{folder ? ' Tap to delete this folder.' : ' Create a note, paste or import one.'}
              </li>
            )}
          </ul>
        </>
      )}
    </section>
  );
}
