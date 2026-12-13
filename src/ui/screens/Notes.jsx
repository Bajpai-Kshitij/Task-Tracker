// Notes, shared by all profiles: TaskTracker/notes/ (Personal/ and Work/
// hold profile notes). Markdown and CSV open here; other files open in
// their own apps.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createFolder, createNote, deleteEntry, deleteFolder, fileKind, findByTitle, findNoteFuzzy, listTree, moveNote, readNote, saveNote, searchNotes } from '../../core/notes/notes.js';
import { setChecked } from '../../core/markdown.js';
import { parseCsv } from '../../core/csv.js';
import { TaskFolder } from '../../native/taskFolder.js';
import { createFolderStore } from '../../native/folderStore.js';
import { MarkdownView } from '../components/MarkdownView.jsx';
import { NoteEditor } from '../components/NoteEditor.jsx';
import { BackIcon, CheckIcon, CloseIcon, EditIcon, FileIcon, FolderIcon, ImportIcon, MoreIcon, NotesIcon, PasteIcon, PdfIcon, PlusIcon, SearchIcon, TableIcon } from '../icons.jsx';
import { useTitle } from '../title.js';
import { useToast } from '../useToast.js';

const SAMSUNG_NOTES = 'com.samsung.android.app.notes';
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseName = (p) => p.split('/').pop().replace(/\.md$/i, '');
const KIND_ICON = { note: NotesIcon, table: TableIcon, pdf: PdfIcon, sheet: TableIcon, text: FileIcon, other: FileIcon };

function findFolder(tree, path) {
  if (!path) return tree;
  for (const seg of path.split('/')) {
    const next = tree.find((n) => n.isDir && n.name === seg);
    if (!next) return [];
    tree = next.children;
  }
  return tree;
}

function CsvView({ text }) {
  let table;
  try { table = parseCsv(text); } catch (e) { return <p className="error">{e.message}</p>; }
  return (
    <div className="scroll">
      <table className="csv">
        <thead><tr>{table.header.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{table.rows.map((r, i) => <tr key={i}>{table.header.map((h, j) => <td key={j}>{r[h]}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Prompt({ title, fields, onSave, onClose }) {
  const [values, setValues] = useState(Object.fromEntries(fields.map((f) => [f.key, f.value ?? ''])));
  return (
    <div className="sheet">
      <h3>{title}</h3>
      {fields.map((f) => (f.multiline
        ? <textarea key={f.key} rows={10} placeholder={f.placeholder} value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
        : <input key={f.key} autoFocus={f.autoFocus} placeholder={f.placeholder} value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />))}
      <div className="chips end">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={() => onSave(values)}>Save</button>
      </div>
    </div>
  );
}

export function Notes({ folder: root, openRequest, onOpened }) {
  const store = useMemo(() => createFolderStore(TaskFolder, root.uri), [root.uri]);
  const [tree, setTree] = useState(null);
  const [dir, setDir] = useState('');
  const [open, setOpen] = useState(null); // {path, kind, text}
  const [draft, setDraft] = useState(null); // text while editing
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [menu, setMenu] = useState(false);
  const [noteMenu, setNoteMenu] = useState(false);
  const [prompt, setPrompt] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const [pathPop, setPathPop] = useState(false);

  const reload = useCallback(async () => {
    try { setTree(await listTree(store)); } catch (e) { setError(e.message); }
  }, [store]);
  useEffect(() => { reload(); }, [reload]);
  // Opened from a task's [[note]] link.
  useEffect(() => {
    if (!openRequest || !tree) return;
    const path = findNoteFuzzy(tree, openRequest);
    onOpened();
    if (path) openFile({ path, kind: 'note' }); else setError(`No note found for "${openRequest}". Put it in Notes (e.g. Personal/DSA).`);
  }, [openRequest, tree]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    try { const r = await fn(); setError(''); await reload(); return r ?? true; } catch (e) {
      if (e.code !== 'CANCELLED') setError(e.message);
      return false;
    }
  };

  const openFile = async (node, edit = false) => {
    const kind = node.kind ?? fileKind(node.path);
    if (!['note', 'table', 'text'].includes(kind)) {
      await run(() => TaskFolder.openFile({ uri: root.uri, path: `notes/${node.path}` }));
      return;
    }
    const text = await readNote(store, node.path);
    if (text === null) { setError(`Not found: ${node.path}`); return; }
    setOpen({ path: node.path, kind, text });
    setDraft(edit ? text : null);
    setSearching(false);
    setDir(parentOf(node.path));
  };

  const toggleSearch = () => { setSearching(!searching); setQuery(''); setResults([]); };
  const search = async (q) => { setQuery(q); setResults(q.trim() ? await searchNotes(store, q) : []); };
  const saveDraft = async () => {
    if (await run(() => saveNote(store, open.path, draft))) { setOpen({ ...open, text: draft }); setDraft(null); }
  };

  // Top bar: a short path (tap for the whole path) and the search toggle.
  const segs = ['Notes', ...(dir ? dir.split('/') : []), ...(open ? [baseName(open.path)] : [])];
  const short = segs.length > 3 ? [segs[0], '…', segs[segs.length - 1]] : segs;
  useTitle(
    <div className="crumb-title">
      <button className="crumb-btn ellipsis" onClick={() => setPathPop(!pathPop)}>{short.join(' › ')}</button>
      {!open && (
        <button className={`icon-btn ${searching ? 'accent' : ''}`} aria-label={searching ? 'Close search' : 'Search'} onClick={toggleSearch}>
          {searching ? <CloseIcon /> : <SearchIcon />}
        </button>
      )}
    </div>,
    [dir, open?.path, searching, pathPop],
  );
  const pathPopover = pathPop && (
    <>
      <div className="scrim show clear" onClick={() => setPathPop(false)} />
      <div className="path-pop">
        {segs.map((s, i) => {
          const isNote = open && i === segs.length - 1;
          const target = segs.slice(1, i + 1).join('/');
          return (
            <button key={i} style={{ paddingLeft: 12 + i * 12 }} disabled={isNote}
              onClick={() => { setPathPop(false); setOpen(null); setDraft(null); setSearching(false); setDir(i === 0 ? '' : target); }}>
              {isNote ? <NotesIcon /> : <FolderIcon />}<span>{s}</span>
            </button>
          );
        })}
      </div>
    </>
  );

  if (!tree) return error ? <p className="error">{error}</p> : <p className="empty">Loading…</p>;

  // ---------------------------------------------------------- one file open
  if (open) {
    return (
      <section className="note-page">
        {pathPopover}
        <div className="note-bar">
          <button className="icon-btn" aria-label="Back" onClick={async () => { if (draft !== null && draft !== open.text) await saveDraft(); setOpen(null); setDraft(null); }}><BackIcon /></button>
          <span className="grow" />
          {draft === null
            ? <button className="icon-btn" aria-label="Edit" onClick={() => setDraft(open.text)}><EditIcon /></button>
            : <button className="icon-btn accent" aria-label="Save" onClick={saveDraft}><CheckIcon /></button>}
          <button className="icon-btn" aria-label="More" onClick={() => setNoteMenu(!noteMenu)}><MoreIcon /></button>
        </div>
        {noteMenu && (
          <div className="popover">
            <button onClick={() => { setNoteMenu(false); setPrompt({ kind: 'move' }); }}>Rename or move</button>
            <button onClick={() => { setNoteMenu(false); run(() => TaskFolder.shareText({ title: baseName(open.path), text: open.text, package: SAMSUNG_NOTES })); }}>Send to Samsung Notes</button>
            <button className="danger" onClick={async () => {
              setNoteMenu(false);
              if (window.confirm(`Delete "${baseName(open.path)}"?`) && await run(() => deleteEntry(store, open.path))) setOpen(null);
            }}>Delete</button>
          </div>
        )}
        {error && <p className="banner error">{error}</p>}
        {prompt?.kind === 'move' && (
          <Prompt title="Rename or move" fields={[{ key: 'to', value: open.path.replace(/\.md$/i, ''), autoFocus: true }]} onClose={() => setPrompt(null)}
            onSave={async ({ to }) => { const p = await run(() => moveNote(store, open.path, to)); if (p) { setPrompt(null); setOpen({ ...open, path: p }); } }} />
        )}
        {draft !== null ? (
          <NoteEditor initial={draft} onChange={setDraft} autoFocus />
        ) : open.kind === 'table' ? <CsvView text={open.text} />
          : open.kind === 'text' ? <pre className="plain">{open.text}</pre>
          : (
            <MarkdownView text={open.text}
              onToggle={async (line, checked) => {
                const text = setChecked(open.text, line, checked);
                if (await run(() => saveNote(store, open.path, text))) setOpen({ ...open, text });
              }}
              onWiki={(target) => { const p = findByTitle(tree, target); if (p) openFile({ path: p, kind: 'note' }); else setError(`No note called "${target}"`); }} />
          )}
      </section>
    );
  }

  // ---------------------------------------------------------- folder view
  const here = findFolder(tree, dir);
  const target = `notes${dir ? `/${dir}` : ''}`;

  return (
    <section>
      {pathPopover}
      {searching && <input className="search-box" autoFocus placeholder="Search notes" value={query} onChange={(e) => search(e.target.value)} />}
      {error && <p className="banner error">{error}</p>}
      {toast && <p className="banner toast" onClick={() => setToast('')}>{toast}</p>}

      {searching ? (
        <ul className="list">
          {query.trim() && results.length === 0 && <li className="muted">No matches.</li>}
          {results.map((r) => (
            <li key={r.path} onClick={() => openFile({ path: r.path, kind: fileKind(r.path) })}>
              <div className="row-title">{r.path.replace(/\.md$/i, '')}</div>
              {r.lines.map((l) => <div key={l.line} className="muted small ellipsis">{l.text}</div>)}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="list">
          {dir && <li onClick={() => setDir(parentOf(dir))}><span className="row-icon"><BackIcon /></span><span>Back</span></li>}
          {here.map((n) => {
            const Icon = n.isDir ? FolderIcon : KIND_ICON[n.kind] ?? FileIcon;
            return (
              <li key={n.path} onClick={() => (n.isDir ? setDir(n.path) : openFile(n))}>
                <span className={`row-icon ${n.isDir ? 'folder' : n.kind}`}><Icon /></span>
                <span className="grow ellipsis">{n.name}</span>
                {n.isDir && <span className="muted small">{n.children.length}</span>}
              </li>
            );
          })}
          {here.length === 0 && (
            <li className="muted empty-row">
              Empty folder.{dir && <button className="link danger" onClick={async (e) => { e.stopPropagation(); if (await run(() => deleteFolder(store, dir))) setDir(parentOf(dir)); }}>Delete folder</button>}
            </li>
          )}
        </ul>
      )}

      {menu && (
        <>
          <div className="scrim show" onClick={() => setMenu(false)} />
          <div className="fab-menu">
            <button onClick={() => { setMenu(false); setPrompt({ kind: 'note' }); }}><NotesIcon />New note</button>
            <button onClick={() => { setMenu(false); setPrompt({ kind: 'folder' }); }}><FolderIcon />New folder</button>
            <button onClick={async () => { setMenu(false); const r = await run(() => TaskFolder.importFiles({ uri: root.uri, folder: target })); if (r?.names) setToast(`Imported ${r.names.join(', ')}`); }}><ImportIcon />Import a file</button>
            <button onClick={async () => { setMenu(false); const r = await run(() => TaskFolder.importFolder({ uri: root.uri, folder: target })); if (r?.name) setToast(`Imported folder ${r.name} (${r.count} files)`); }}><FolderIcon />Import a folder</button>
            <button onClick={() => { setMenu(false); setPrompt({ kind: 'paste' }); }}><PasteIcon />Paste</button>
            <button onClick={() => { setMenu(false); run(() => TaskFolder.openApp({ package: SAMSUNG_NOTES })); }}><NotesIcon />Samsung Notes</button>
          </div>
        </>
      )}
      {prompt?.kind === 'note' && (
        <Prompt title="New note" fields={[{ key: 'name', placeholder: 'Title', autoFocus: true }]} onClose={() => setPrompt(null)}
          onSave={async ({ name }) => { const p = await run(() => createNote(store, dir, name || 'Untitled', '')); if (p) { setPrompt(null); openFile({ path: p, kind: 'note' }, true); } }} />
      )}
      {prompt?.kind === 'folder' && (
        <Prompt title="New folder" fields={[{ key: 'name', placeholder: 'Folder name', autoFocus: true }]} onClose={() => setPrompt(null)}
          onSave={async ({ name }) => { const p = await run(() => createFolder(store, dir, name)); if (p) { setPrompt(null); setDir(p); } }} />
      )}
      {prompt?.kind === 'paste' && (
        <Prompt title="Paste" onClose={() => setPrompt(null)}
          fields={[{ key: 'name', placeholder: 'File name (e.g. list.md, data.csv)', autoFocus: true }, { key: 'text', placeholder: 'Paste the whole file here', multiline: true }]}
          onSave={async ({ name, text }) => { const p = await run(() => createNote(store, dir, name || 'Pasted', text, { keepExtension: true })); if (p) { setPrompt(null); openFile({ path: p, kind: fileKind(p) }); } }} />
      )}
      {!menu && !prompt && <button className="fab" aria-label="New" onClick={() => setMenu(true)}><PlusIcon /></button>}
    </section>
  );
}
