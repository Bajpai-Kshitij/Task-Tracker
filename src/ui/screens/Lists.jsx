// Lists: everything kept in files, editable here.
//   Lists     → feeds/*.csv|md (study, implementation …): next item drips into Today
//   Reminders → reminders.csv (show on a date until done)
//   Repeating → recurring.csv (every day / N days / weekdays / monthly / yearly)
//   Finished  → done.csv (history; rows can be deleted for good)
import { useCallback, useEffect, useState } from 'react';
import {
  birthdayRows, createFeed, deleteFeed, deleteFeedItem, deleteHistoryRow, deleteListRow, itemsFromNotes, itemsFromTable, itemsFromText,
  readFeedItems, readHistory, readList, removeTasks, saveFeedItem, saveListRow, setFeedItemDone, tasksOutOfStep,
} from '../../core/lists/lists.js';
import { readXlsx } from '../../core/lists/xlsx.js';
import { parseCsv } from '../../core/csv.js';
import { feedProgress, listFeedFiles } from '../../core/feeds/feeds.js';
import { DEFAULT_RULES_YAML, feedRule, parseRules, revisionMethod, RULES_FILE, WEEKDAYS } from '../../core/rules/rules.js';
import { readTasks } from '../../core/tasks/taskFiles.js';
import { listTree, readNote } from '../../core/notes/notes.js';
import { createFolderStore } from '../../native/folderStore.js';
import { RevisionPicker, revisionFromRule, revisionSettings } from '../components/RevisionPicker.jsx';
import { setFeedRule } from '../../core/rules/edit.js';
import { TaskFolder } from '../../native/taskFolder.js';
import { BackIcon, CloseIcon, ImportIcon, PlusIcon, SettingsIcon } from '../icons.jsx';
import { useToast } from '../useToast.js';

const TABS = [['lists', 'Lists'], ['reminders', 'Reminders'], ['recurring', 'Repeating'], ['done', 'Finished']];
const prettyFeed = (f) => f.replace(/\.(csv|md)$/i, '').replace(/_/g, ' ');
const IMPORTANT_HINT = 'Important = it matters for your goals, so it goes to Do first. Not important = Quick.';

async function saveFeedSettings(store, file, settings) {
  const text = (await store.readText(RULES_FILE)) ?? DEFAULT_RULES_YAML;
  await store.writeText(RULES_FILE, setFeedRule(text, file, settings));
}

/** Reads a picked file into list items (Excel, CSV, Markdown or text). */
async function itemsFromPickedFile(today) {
  const file = await TaskFolder.pickFile();
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const name = file.name.replace(/\.[^.]+$/, '');
  if (/\.xlsx$/i.test(file.name)) { const t = readXlsx(bytes); return { name, items: itemsFromTable(t.header, t.rows) }; }
  const text = new TextDecoder().decode(bytes);
  if (/\.(csv|tsv)$/i.test(file.name)) {
    const { header, rows } = parseCsv(text);
    return { name, items: itemsFromTable(header, rows.map((r) => header.map((h) => r[h]))) };
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Old .xls files are not supported; save it as .xlsx or .csv');
  return { name, items: itemsFromText(text, today) };
}

function ListSettings({ store, file, rules, onSaved, onDeleted, onClose, run }) {
  const rule = feedRule(rules, file);
  const [v, setV] = useState({ onToday: rule.per_day > 0, perDay: String(rule.per_day || 1) });
  const [rev, setRev] = useState(() => revisionFromRule(rule, revisionMethod(rules, file)));
  const [stale, setStale] = useState(null); // open tasks the new settings would not create

  if (stale) {
    return (
      <div className="sheet">
        <h3>Update Today?</h3>
        <p>{stale.length} open task{stale.length === 1 ? '' : 's'} from {prettyFeed(file)} no longer match{stale.length === 1 ? 'es' : ''} the new settings:</p>
        <ul className="list">
          {stale.map((t) => (
            <li key={t.id} className="history-row">
              <span className="grow">{t.title}</span>
              <span className="muted small">{t.show_from ? `later · ${t.show_from}` : t.status === 'paused' ? 'paused' : 'on Today'}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">Removing takes them off Today/Later. They are not marked done; list items stay unfinished in the list.</p>
        <div className="chips end">
          <button onClick={onSaved}>Keep them</button>
          <button className="primary" onClick={async () => { if (await run(() => removeTasks(store, stale.map((t) => t.id)))) onSaved(); }}>Remove them</button>
        </div>
      </div>
    );
  }
  return (
    <div className="sheet">
      <h3>{prettyFeed(file)} settings</h3>
      <label className="check"><input type="checkbox" checked={v.onToday} onChange={(e) => setV({ ...v, onToday: e.target.checked })} /> Add items to Today</label>
      <label className="field">Items on Today at a time<input inputMode="numeric" value={v.perDay} disabled={!v.onToday} onChange={(e) => setV({ ...v, perDay: e.target.value })} /></label>
      <RevisionPicker value={rev} onChange={setRev} />
      <div className="chips end">
        <button className="danger" onClick={async () => {
          let c;
          if (!(await run(async () => { c = await deleteFeed(store, file, { dryRun: true }); }))) return;
          const msg = `Delete the list "${prettyFeed(file)}" for good?\n\nThis removes ${c.items} items, ${c.open} open task${c.open === 1 ? '' : 's'} on Today/Later and ${c.finished} finished entr${c.finished === 1 ? 'y' : 'ies'}. It cannot be undone.`;
          if (window.confirm(msg) && await run(() => deleteFeed(store, file))) onDeleted(c);
        }}>Delete list</button>
        <span className="grow" />
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={async () => {
          let found = [];
          const ok = await run(async () => {
            await saveFeedSettings(store, file, { per_day: v.onToday ? Math.max(1, parseInt(v.perDay, 10) || 1) : 0, ...revisionSettings(rev) });
            const { rules: next } = parseRules((await store.readText(RULES_FILE)) ?? '');
            if (next) found = tasksOutOfStep((await readTasks(store)).rows, next, file);
          });
          if (ok && found.length) setStale(found);
          else if (ok) onSaved();
        }}>Save</button>
      </div>
    </div>
  );
}

function NewList({ store, root, today, onCreated, onClose, run }) {
  const [v, setV] = useState({ name: '', perDay: '1', items: [] });
  const [rev, setRev] = useState({ revision: 'off', days: '1, 3, 7, 21', mixEvery: '2', patternAfter: '7' });
  const [note, setNote] = useState('');
  const [folders, setFolders] = useState(null);
  return (
    <div className="sheet">
      <h3>New list</h3>
      <label className="field">Name<input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Coding questions" /></label>
      <RevisionPicker value={rev} onChange={setRev} />
      <label className="field">Items on Today at a time<input inputMode="numeric" value={v.perDay} onChange={(e) => setV({ ...v, perDay: e.target.value })} /></label>
      <button onClick={() => run(async () => {
        const got = await itemsFromPickedFile(today);
        setV((cur) => ({ ...cur, items: got.items, name: cur.name || got.name }));
        setNote(`${got.items.length} items found${got.items.some((i) => i.done) ? `, ${got.items.filter((i) => i.done).length} already done` : ''}.`);
      })}><ImportIcon /> Fill from a file (Excel, CSV, Markdown, text)</button>
      <button onClick={() => run(async () => {
        const tree = await listTree(root);
        const out = [];
        const walk = (nodes) => nodes.forEach((n) => { if (n.isDir) { out.push(n); walk(n.children); } });
        walk(tree);
        setFolders(out);
      })}><ImportIcon /> Fill from a notes folder (each note = a pattern)</button>
      {folders && (
        <div className="chips">
          {folders.length === 0 && <span className="muted small">No folders in Notes.</span>}
          {folders.map((f) => (
            <button key={f.path} onClick={() => run(async () => {
              const notes = [];
              for (const n of f.children) if (!n.isDir && n.kind === 'note') notes.push({ title: n.name, text: (await readNote(root, n.path)) ?? '' });
              const items = itemsFromNotes(notes, today);
              setV((cur) => ({ ...cur, items, name: cur.name || f.name }));
              setRev((cur) => ({ ...cur, revision: 'pattern' }));
              setFolders(null);
              setNote(`${items.length} items from ${notes.length} notes; each note is a pattern.`);
            })}>{f.path}</button>
          ))}
        </div>
      )}
      {note && <p className="muted small">{note}</p>}
      <div className="chips end">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!v.name.trim()} onClick={async () => {
          let file;
          const ok = await run(async () => {
            file = await createFeed(store, v.name, v.items);
            await saveFeedSettings(store, file, { per_day: Math.max(0, parseInt(v.perDay, 10) || 1), ...revisionSettings(rev) });
          });
          if (ok) onCreated(file);
        }}>Create</button>
      </div>
    </div>
  );
}

function FeedItems({ store, file, today, rules, onBack, onRulesChanged, onDeleted, run }) {
  const [items, setItems] = useState(null);
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [settings, setSettings] = useState(false);
  const reload = useCallback(async () => setItems(await readFeedItems(store, file)), [store, file]);
  useEffect(() => { reload().catch(() => setItems([])); }, [reload]);
  const act = async (fn) => { if (await run(fn)) await reload(); };
  if (!items) return <p className="empty">Loading…</p>;
  const rule = feedRule(rules, file);
  const visible = showDone ? items : items.filter((i) => !i.done);
  const doneCount = items.filter((i) => i.done).length;

  return (
    <div>
      <div className="note-bar">
        <button className="icon-btn" aria-label="Back" onClick={onBack}><BackIcon /></button>
        <b className="grow ellipsis">{prettyFeed(file)}</b>
        <span className="muted small">{doneCount}/{items.length}</span>
        <button className="icon-btn" aria-label="List settings" onClick={() => setSettings(true)}><SettingsIcon /></button>
      </div>
      <p className="muted small">
        {rule.per_day === 0 ? 'Not added to Today.' : `${rule.per_day} on Today at a time.`} {{
          spaced: `Revised after ${rule.revise_after_days.join(', ')} days.`, mix: `Random re-solve every ${rule.mix_every_days} days.`,
          pattern: `Pattern practice ${rule.pattern_after_days} days after a pattern is done.`, off: 'No revision.',
        }[revisionMethod(rules, file)]}
      </p>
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
      {settings && <ListSettings store={store} file={file} rules={rules} run={run} onClose={() => setSettings(false)} onSaved={() => { setSettings(false); onRulesChanged(); }} onDeleted={onDeleted} />}
    </div>
  );
}

const MODES = [['daily', 'Every day'], ['every', 'Every N days'], ['weekdays', 'Weekdays'], ['monthly', 'Monthly'], ['yearly', 'Yearly']];
const modeOf = (r) => (r?.yearly ? 'yearly' : r?.monthly ? 'monthly' : r?.days ? 'weekdays' : r?.every && r.every !== '1' ? 'every' : 'daily');

function RepeatForm({ initial, onSave, onDelete, onClose }) {
  const [mode, setMode] = useState(modeOf(initial));
  const [v, setV] = useState({ title: '', every: '2', days: '', monthly: '', yearly: '', size: 'small', important: '', ...initial });
  const days = v.days ? v.days.split(/\s+/).filter(Boolean) : [];
  const monthDays = v.monthly ? v.monthly.split(/[\s,]+/).filter(Boolean) : [];
  const toggle = (list, x) => (list.includes(x) ? list.filter((d) => d !== x) : [...list, x]);
  const yearlyDate = v.yearly ? `2028-${v.yearly}` : '';
  const save = () => onSave({
    title: v.title, size: v.size || 'small', important: v.important,
    every: mode === 'every' ? v.every : '', days: mode === 'weekdays' ? v.days : '',
    monthly: mode === 'monthly' ? v.monthly : '', yearly: mode === 'yearly' ? v.yearly : '',
  });
  return (
    <div className="sheet">
      <h3>{initial ? 'Edit' : 'New'} repeating task</h3>
      <label className="field">Title<input autoFocus value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
      <div className="tabs">{MODES.map(([k, label]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{label}</button>)}</div>
      {mode === 'every' && <label className="field">Every how many days<input inputMode="numeric" value={v.every} onChange={(e) => setV({ ...v, every: e.target.value })} /></label>}
      {mode === 'weekdays' && (
        <div className="sizes">{WEEKDAYS.map((d) => (
          <button key={d} className={days.includes(d) ? 'on' : ''} onClick={() => setV({ ...v, days: WEEKDAYS.filter((x) => toggle(days, d).includes(x)).join(' ') })}>{d.slice(0, 2)}</button>
        ))}</div>
      )}
      {mode === 'monthly' && (
        <div className="month-grid">{Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
          <button key={d} className={monthDays.includes(d) ? 'on' : ''} onClick={() => setV({ ...v, monthly: toggle(monthDays, d).sort((a, b) => a - b).join(' ') })}>{d}</button>
        ))}</div>
      )}
      {mode === 'yearly' && <label className="field">Every year on<input type="date" value={yearlyDate} onChange={(e) => setV({ ...v, yearly: e.target.value.slice(5) })} /></label>}
      <div className="field">How big
        <div className="sizes">{['small', 'medium', 'big'].map((s) => <button key={s} className={v.size === s ? 'on' : ''} onClick={() => setV({ ...v, size: s })}>{s}</button>)}</div>
      </div>
      <label className="check"><input type="checkbox" checked={v.important !== 'false'} onChange={(e) => setV({ ...v, important: e.target.checked ? '' : 'false' })} /> Important</label>
      <p className="muted small">{IMPORTANT_HINT}</p>
      <div className="chips end">
        {onDelete && <button className="danger" onClick={onDelete}>Delete</button>}
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={save}>Save</button>
      </div>
    </div>
  );
}

function ReminderForm({ initial, onSave, onDelete, onClose }) {
  const [v, setV] = useState({ title: '', on: '', size: 'small', important: '', ...initial });
  return (
    <div className="sheet">
      <h3>{initial ? 'Edit' : 'New'} reminder</h3>
      <label className="field">Title<input autoFocus value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
      <label className="field">On<input type="date" value={v.on} onChange={(e) => setV({ ...v, on: e.target.value })} /></label>
      <div className="field">How big
        <div className="sizes">{['small', 'medium', 'big'].map((s) => <button key={s} className={(v.size || 'small') === s ? 'on' : ''} onClick={() => setV({ ...v, size: s })}>{s}</button>)}</div>
      </div>
      <label className="check"><input type="checkbox" checked={v.important !== 'false'} onChange={(e) => setV({ ...v, important: e.target.checked ? '' : 'false' })} /> Important</label>
      <p className="muted small">{IMPORTANT_HINT}</p>
      <div className="chips end">
        {onDelete && <button className="danger" onClick={onDelete}>Delete</button>}
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={() => onSave({ title: v.title, on: v.on, size: v.size, important: v.important })}>Save</button>
      </div>
    </div>
  );
}

function BirthdayImport({ rows, onAdd, onClose }) {
  const [picked, setPicked] = useState(() => new Set(rows.map((r) => r.title)));
  return (
    <div className="sheet">
      <h3>Birthdays and anniversaries</h3>
      <p className="muted small">From your phone's contacts. Each becomes a yearly repeating task.</p>
      {rows.length === 0 && <p className="muted">None found that are not already added.</p>}
      <ul className="list">
        {rows.map((r) => (
          <li key={r.title} className="item-row">
            <input type="checkbox" checked={picked.has(r.title)} onChange={() => { const n = new Set(picked); n.has(r.title) ? n.delete(r.title) : n.add(r.title); setPicked(n); }} />
            <span className="grow">{r.title}</span><span className="muted small">{r.yearly}</span>
          </li>
        ))}
      </ul>
      <div className="chips end">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={picked.size === 0} onClick={() => onAdd(rows.filter((r) => picked.has(r.title)))}>Add {picked.size}</button>
      </div>
    </div>
  );
}

function describeRepeat(r) {
  if (r.yearly) return `every year on ${r.yearly}`;
  if (r.monthly) return `monthly on ${r.monthly.split(/[\s,]+/).join(', ')}`;
  if (r.days) return `on ${r.days.split(/\s+/).join(', ')}`;
  return `${r.every && r.every !== '1' ? `every ${r.every} days` : 'every day'}${r.last_done ? ` · last ${r.last_done}` : ''}`;
}

export function Lists({ data, error: loadError, reload: reloadProfile, folder }) {
  const [tab, setTab] = useState('lists');
  const [view, setView] = useState({ tab: null, rows: [] }); // rows always belong to view.tab
  const [openFeed, setOpenFeed] = useState(null);
  const [form, setForm] = useState(null);
  const [newList, setNewList] = useState(false);
  const [birthdays, setBirthdays] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const store = data?.store;

  const reload = useCallback(async () => {
    if (!store) return;
    try {
      let rows;
      if (tab === 'lists') rows = await Promise.all((await listFeedFiles(store)).map((f) => feedProgress(store, f)));
      else if (tab === 'done') rows = await readHistory(store);
      else rows = await readList(store, tab);
      setView({ tab, rows });
    } catch (e) { setError(e.message); }
  }, [store, tab]);
  useEffect(() => { reload(); }, [reload]);

  const run = async (fn) => {
    try { await fn(); setError(''); return true; } catch (e) { if (e.code !== 'CANCELLED') setError(e.message); return false; }
  };
  if (!data) return loadError ? <p className="error">{loadError}</p> : <p className="empty">Loading…</p>;

  if (openFeed) {
    return (
      <FeedItems store={store} file={openFeed} today={data.today} rules={data.rules} run={run}
        onRulesChanged={() => { reloadProfile(); setToast('List settings saved.'); }}
        onDeleted={(c) => { setOpenFeed(null); reloadProfile(); reload(); setToast(`List deleted: ${c.items} items, ${c.open} open tasks, ${c.finished} finished entries.`); }}
        onBack={() => { setOpenFeed(null); reload(); }} />
    );
  }
  const rows = view.tab === tab ? view.rows : null;
  const rulesSaved = () => reloadProfile();

  return (
    <section>
      <div className="tabs">
        {TABS.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {error && <p className="banner error">{error}</p>}
      {toast && <p className="banner toast">{toast}</p>}
      {!rows && <p className="empty">Loading…</p>}

      {rows && tab === 'lists' && (
        <>
          <p className="muted small">Each list sends its next item to Today. Tap a list to see and edit every item; ⚙ inside sets revision and how many go to Today.</p>
          <ul className="list">
            {rows.map((f) => {
              const rule = feedRule(data.rules, f.file);
              return (
                <li key={f.file} onClick={() => setOpenFeed(f.file)}>
                  <div className="grow">
                    <div>{prettyFeed(f.file)}</div>
                    <div className="muted small">{rule.per_day === 0 ? 'not on Today' : `${rule.per_day} at a time`}{{ spaced: ' · spaced revision', mix: ' · random mix', pattern: ' · pattern practice', off: '' }[revisionMethod(data.rules, f.file)]}</div>
                  </div>
                  <progress value={f.done} max={f.total || 1} />
                  <span className="muted small">{f.done}/{f.total}</span>
                </li>
              );
            })}
            {rows.length === 0 && <li className="muted">No lists yet.</li>}
          </ul>
        </>
      )}

      {rows && (tab === 'reminders' || tab === 'recurring') && (
        <>
          {tab === 'recurring' && (
            <button className="wide" onClick={() => run(async () => {
              const { events } = await TaskFolder.readContactEvents();
              setBirthdays(birthdayRows(events, rows.map((r) => r.row)));
            })}>🎂 Import birthdays and anniversaries from contacts</button>
          )}
          <ul className="list">
            {rows.map(({ index, row }) => (
              <li key={index} onClick={() => setForm({ index, row })}>
                <div className="grow">
                  <div className={row.done ? 'struck' : ''}>{row.title}</div>
                  <div className="muted small">{tab === 'reminders' ? `${row.on}${row.done ? ` · done ${row.done}` : ''}` : describeRepeat(row)} · {row.size || 'small'}</div>
                </div>
              </li>
            ))}
            {rows.length === 0 && <li className="muted">Nothing yet.</li>}
          </ul>
        </>
      )}

      {rows && tab === 'done' && (
        <ul className="list">
          {rows.slice(0, 500).map((d) => (
            <li key={d.i} className="item-row">
              <div className="grow">
                <div className={d.title ? '' : 'muted'}>{d.title || '(empty row)'}</div>
                <div className="muted small">{d.outcome || '—'} · {d.done || 'no date'}</div>
              </div>
              <button className="icon-btn small" aria-label="Delete" onClick={async () => {
                if (window.confirm(`Delete "${d.title || 'this empty row'}" from history for good?`) && await run(() => deleteHistoryRow(store, d.i))) reload();
              }}><CloseIcon /></button>
            </li>
          ))}
          {rows.length === 0 && <li className="muted">Nothing finished yet.</li>}
        </ul>
      )}

      {form && tab === 'recurring' && (
        <RepeatForm initial={form.row} onClose={() => setForm(null)}
          onDelete={form.index !== null ? async () => { if (window.confirm('Delete this repeating task?') && await run(() => deleteListRow(store, tab, form.index))) { setForm(null); reload(); } } : null}
          onSave={async (v) => { if (await run(() => saveListRow(store, data.rules, tab, form.index, v))) { setForm(null); setToast('Saved. It shows on Today on its day.'); reload(); rulesSaved(); } }} />
      )}
      {form && tab === 'reminders' && (
        <ReminderForm initial={form.row} onClose={() => setForm(null)}
          onDelete={form.index !== null ? async () => { if (window.confirm('Delete this reminder?') && await run(() => deleteListRow(store, tab, form.index))) { setForm(null); reload(); } } : null}
          onSave={async (v) => { if (await run(() => saveListRow(store, data.rules, tab, form.index, v))) { setForm(null); setToast('Saved. It shows on Today from its date.'); reload(); rulesSaved(); } }} />
      )}
      {newList && (
        <NewList store={store} root={createFolderStore(TaskFolder, folder.uri)} today={data.today} run={run} onClose={() => setNewList(false)}
          onCreated={(file) => { setNewList(false); reloadProfile(); reload(); setOpenFeed(file); }} />
      )}
      {birthdays && (
        <BirthdayImport rows={birthdays} onClose={() => setBirthdays(null)}
          onAdd={async (picked) => {
            const ok = await run(async () => { for (const r of picked) await saveListRow(store, data.rules, 'recurring', null, r); });
            if (ok) { setBirthdays(null); setToast(`Added ${picked.length}.`); reload(); }
          }} />
      )}
      {tab !== 'done' && !form && !newList && !birthdays && (
        <button className="fab" aria-label="Add" onClick={() => (tab === 'lists' ? setNewList(true) : setForm({ index: null, row: null }))}><PlusIcon /></button>
      )}
    </section>
  );
}
