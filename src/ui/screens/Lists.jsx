// Lists: everything kept in files, editable here.
//   Lists     → feeds/*.csv|md (study, implementation …): the next item drips into Today
//   Reminders → reminders.csv (show on a date until done)
//   Repeating → recurring.csv (every N days or on weekdays)
//   Finished  → done.csv (history)
import { useCallback, useEffect, useState } from 'react';
import {
  createFeed, deleteFeedItem, deleteListRow, readFeedItems, readHistory, readList, saveFeedItem, saveListRow, setFeedItemDone,
} from '../../core/lists/lists.js';
import { feedProgress, listFeedFiles } from '../../core/feeds/feeds.js';
import { WEEKDAYS } from '../../core/rules/rules.js';
import { BackIcon, CloseIcon, PlusIcon } from '../icons.jsx';
import { useToast } from '../useToast.js';

const TABS = [['lists', 'Lists'], ['reminders', 'Reminders'], ['recurring', 'Repeating'], ['done', 'Finished']];
const prettyFeed = (f) => f.replace(/\.(csv|md)$/i, '').replace(/_/g, ' ');

function FeedItems({ store, file, today, onBack, run }) {
  const [items, setItems] = useState(null);
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState(null); // {key, title}
  const [showDone, setShowDone] = useState(false);
  const reload = useCallback(async () => setItems(await readFeedItems(store, file)), [store, file]);
  useEffect(() => { reload().catch(() => setItems([])); }, [reload]);
  const act = async (fn) => { if (await run(fn)) await reload(); };
  if (!items) return <p className="empty">Loading…</p>;
  const visible = showDone ? items : items.filter((i) => !i.done);
  const doneCount = items.filter((i) => i.done).length;

  return (
    <div>
      <div className="note-bar">
        <button className="icon-btn" aria-label="Back" onClick={onBack}><BackIcon /></button>
        <b className="grow ellipsis">{prettyFeed(file)}</b>
        <span className="muted small">{doneCount}/{items.length} done</span>
      </div>
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (adding.trim()) act(() => saveFeedItem(store, file, null, adding)).then(() => setAdding('')); }}>
        <input placeholder="Add an item" value={adding} onChange={(e) => setAdding(e.target.value)} />
        <button className="primary" type="submit" aria-label="Add"><PlusIcon /></button>
      </form>
      <label className="check muted small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show finished</label>
      <ul className="list">
        {visible.map((i) => (
          <li key={i.key} className="item-row">
            <input type="checkbox" checked={Boolean(i.done)} onChange={() => act(() => setFeedItemDone(store, file, i.key, i.done ? '' : today))} />
            {editing?.key === i.key ? (
              <form className="grow add-row" onSubmit={(e) => { e.preventDefault(); act(() => saveFeedItem(store, file, i.key, editing.title)).then(() => setEditing(null)); }}>
                <input autoFocus value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                <button className="primary" type="submit">Save</button>
              </form>
            ) : (
              <span className={`grow ${i.done ? 'struck' : ''}`} onClick={() => setEditing({ key: i.key, title: i.title })}>{i.title}</span>
            )}
            <button className="icon-btn small" aria-label="Delete" onClick={() => window.confirm(`Delete "${i.title}"?`) && act(() => deleteFeedItem(store, file, i.key))}><CloseIcon /></button>
          </li>
        ))}
        {visible.length === 0 && <li className="muted">Nothing here.</li>}
      </ul>
    </div>
  );
}

function RowForm({ kind, initial, onSave, onDelete, onClose }) {
  const [v, setV] = useState({ title: '', on: '', every: '', days: '', end: '', size: '', important: '', ...initial });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const days = v.days ? v.days.split(/\s+/).filter(Boolean) : [];
  const toggleDay = (d) => setV({ ...v, days: WEEKDAYS.filter((x) => (x === d ? !days.includes(d) : days.includes(x))).join(' ') });
  return (
    <div className="sheet">
      <h3>{initial ? 'Edit' : 'New'} {kind === 'reminders' ? 'reminder' : 'repeating task'}</h3>
      <label className="field">Title<input autoFocus value={v.title} onChange={set('title')} /></label>
      {kind === 'reminders' ? (
        <label className="field">On<input type="date" value={v.on} onChange={set('on')} /></label>
      ) : (
        <>
          <label className="field">Every how many days (empty = every day)<input inputMode="numeric" value={v.every} onChange={set('every')} /></label>
          <div className="field">Or only on
            <div className="sizes">{WEEKDAYS.map((d) => <button key={d} className={days.includes(d) ? 'on' : ''} onClick={() => toggleDay(d)}>{d.slice(0, 2)}</button>)}</div>
          </div>
          <label className="field">Until (optional)<input type="date" value={v.end} onChange={set('end')} /></label>
          <div className="field">Size
            <div className="sizes">{['', 'small', 'medium', 'big'].map((s) => <button key={s} className={v.size === s ? 'on' : ''} onClick={() => setV({ ...v, size: s })}>{s || 'default'}</button>)}</div>
          </div>
        </>
      )}
      <label className="check"><input type="checkbox" checked={v.important !== 'false'} onChange={(e) => setV({ ...v, important: e.target.checked ? '' : 'false' })} /> Important</label>
      <div className="chips end">
        {onDelete && <button className="danger" onClick={onDelete}>Delete</button>}
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={() => onSave(v)}>Save</button>
      </div>
    </div>
  );
}

function describeRepeat(r) {
  const days = r.days ? `on ${r.days.split(/\s+/).join(', ')}` : r.every && r.every !== '1' ? `every ${r.every} days` : 'every day';
  return `${days}${r.end ? ` · until ${r.end}` : ''}${r.last_done ? ` · last ${r.last_done}` : ''}`;
}

export function Lists({ data, error: loadError }) {
  const [tab, setTab] = useState('lists');
  const [feeds, setFeeds] = useState(null);
  const [openFeed, setOpenFeed] = useState(null);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null); // {index, row} | {index: null}
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const store = data?.store;

  const reload = useCallback(async () => {
    if (!store) return;
    try {
      if (tab === 'lists') setFeeds(await Promise.all((await listFeedFiles(store)).map((f) => feedProgress(store, f))));
      else if (tab === 'done') setRows(await readHistory(store));
      else setRows(await readList(store, tab));
    } catch (e) { setError(e.message); }
  }, [store, tab]);
  useEffect(() => { reload(); }, [reload]);

  const run = async (fn) => {
    try { await fn(); setError(''); return true; } catch (e) { setError(e.message); return false; }
  };
  if (!data) return loadError ? <p className="error">{loadError}</p> : <p className="empty">Loading…</p>;

  if (openFeed) {
    return <FeedItems store={store} file={openFeed} today={data.today} run={run} onBack={() => { setOpenFeed(null); reload(); }} />;
  }

  return (
    <section>
      <div className="tabs">
        {TABS.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {error && <p className="banner error">{error}</p>}
      {toast && <p className="banner toast">{toast}</p>}

      {tab === 'lists' && (
        <>
          <p className="muted small">Each list sends its next item to Today. Tap a list to see and edit every item.</p>
          <ul className="list">
            {(feeds ?? []).map((f) => (
              <li key={f.file} onClick={() => setOpenFeed(f.file)}>
                <span className="grow">{prettyFeed(f.file)}</span>
                <progress value={f.done} max={f.total || 1} />
                <span className="muted small">{f.done}/{f.total}</span>
              </li>
            ))}
            {feeds && feeds.length === 0 && <li className="muted">No lists yet.</li>}
          </ul>
        </>
      )}

      {(tab === 'reminders' || tab === 'recurring') && (
        <ul className="list">
          {rows.map(({ index, row }) => (
            <li key={index} onClick={() => setForm({ index, row })}>
              <div className="grow">
                <div className={row.done ? 'struck' : ''}>{row.title}</div>
                <div className="muted small">{tab === 'reminders' ? `${row.on}${row.done ? ` · done ${row.done}` : ''}` : describeRepeat(row)}</div>
              </div>
            </li>
          ))}
          {rows.length === 0 && <li className="muted">Nothing yet.</li>}
        </ul>
      )}

      {tab === 'done' && (
        <ul className="list">
          {rows.slice(0, 300).map((d) => (
            <li key={d.id + d.i} className="history-row">
              <span className="grow">{d.title}</span>
              <span className="muted small">{d.outcome} · {d.done}</span>
            </li>
          ))}
          {rows.length === 0 && <li className="muted">Nothing finished yet.</li>}
        </ul>
      )}

      {form && (
        <RowForm kind={tab} initial={form.row} onClose={() => setForm(null)}
          onDelete={form.index !== null ? async () => { if (window.confirm('Delete this?') && await run(() => deleteListRow(store, tab, form.index))) { setForm(null); reload(); } } : null}
          onSave={async (v) => { if (await run(() => saveListRow(store, data.rules, tab, form.index, v))) { setForm(null); setToast('Saved. It shows on Today when due.'); reload(); } }} />
      )}
      {tab !== 'done' && !form && (
        <button className="fab" aria-label="Add" onClick={async () => {
          if (tab === 'lists') {
            const name = window.prompt('Name of the new list');
            if (name && await run(() => createFeed(store, name))) reload();
          } else setForm({ index: null, row: null });
        }}><PlusIcon /></button>
      )}
    </section>
  );
}
