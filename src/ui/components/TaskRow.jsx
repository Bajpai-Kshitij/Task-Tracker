import { useContext, useState } from 'react';
import { NoteLinkContext } from '../title.js';
import { addDays } from '../../core/localDate.js';
import { MoreIcon } from '../icons.jsx';

const Q_LABEL = { 1: 'Do first', 2: 'Schedule', 3: 'Quick', 4: 'Drop' };
const SIZE_LABEL = { small: 'S', medium: 'M', big: 'B' };

export function Badges({ task }) {
  return (
    <span className="badges">
      <span className={`badge q${task.quadrant}`}>{Q_LABEL[task.quadrant]}</span>
      <span className="badge">{SIZE_LABEL[task.size]}{task.cost ? ` · ${task.cost} min` : ''}</span>
      {task.due && <span className={`badge ${task.overdue ? 'late' : ''}`}>{task.overdue ? 'overdue ' : 'due '}{task.due.slice(5)}</span>}
      {task.source && task.source !== 'manual' && <span className="badge">{task.source}</span>}
    </span>
  );
}

/**
 * One task: tick box, and a short menu. Less-used actions sit under "More".
 * kind: 'today' | 'later' | 'paused'
 */
export function TaskRow({ task, today, busy, kind = 'today', focusChoices, focusDefault, ...on }) {
  const [mode, setMode] = useState(null); // 'menu' | 'more' | 'move' | 'date' | 'split' | 'edit' | 'focus'
  const [date, setDate] = useState(addDays(today, 1));
  const [parts, setParts] = useState('');
  const [edit, setEdit] = useState(null);
  const close = () => setMode(null);
  const openNote = useContext(NoteLinkContext);
  const link = /\[\[([^\]]+)\]\]/.exec(task.notes ?? '')?.[1];
  const notes = (task.notes ?? '').replace(/\[\[[^\]]+\]\]/g, '').trim();
  const run = (fn) => async () => { close(); await fn(); };

  return (
    <li className={`task q${task.quadrant} ${task.focus ? 'focus' : ''}`} data-id={task.id} data-title={task.title} data-from={task.quadrant}>
      <div className="row">
        {kind !== 'paused' && <input type="checkbox" aria-label="Done" disabled={busy} onChange={() => on.onDone(task)} />}
        <div className="body" onClick={() => setMode(mode ? null : 'menu')}>
          {task.focus && <div className="frog">Eat the frog: do this first</div>}
          <div className="title">{task.title}</div>
          <Badges task={task} />
          {notes && <div className="notes">{notes}</div>}
          {link && <button className="link note-link" onClick={(e) => { e.stopPropagation(); openNote(link); }}>📄 Open note: {link}</button>}
        </div>
      </div>

      {mode === 'menu' && (
        <div className="menu">
          {kind === 'later' && <button className="primary" onClick={run(() => on.onToday(task))}>Do today</button>}
          {kind === 'paused' && <button className="primary" onClick={run(() => on.onResume(task))}>Resume</button>}
          {kind === 'today' && on.onFocus && <button onClick={() => setMode('focus')}>Focus</button>}
          {kind !== 'paused' && <button onClick={run(() => on.onPostpone(task, addDays(today, 1)))}>Tomorrow</button>}
          {kind !== 'paused' && <button onClick={() => setMode('date')}>Date…</button>}
          <button onClick={() => { setEdit({ title: task.title, notes: task.notes ?? '', size: task.size, minutes: task.minutes ?? '', due: task.due ?? '', important: task.important !== 'false' }); setMode('edit'); }}>Edit</button>
          <button className="icon-only" aria-label="More" onClick={() => setMode('more')}><MoreIcon /></button>
        </div>
      )}
      {mode === 'more' && (
        <div className="menu">
          {kind !== 'paused' && <button onClick={run(() => on.onPause(task))}>Pause</button>}
          {task.source !== 'part' && kind !== 'paused' && <button onClick={() => setMode('split')}>Split</button>}
          <button onClick={() => setMode('move')}>Move…</button>
          <button className="danger" onClick={run(() => on.onDrop(task))}>Drop</button>
          <button onClick={close}>Close</button>
        </div>
      )}
      {mode === 'move' && (
        <div className="menu">
          {[1, 2, 3, 4].filter((q) => q !== task.quadrant).map((q) => (
            <button key={q} className={`q-btn q${q}`} onClick={run(() => on.onMove(task, q))}>{Q_LABEL[q]}</button>
          ))}
          <button onClick={close}>Cancel</button>
        </div>
      )}
      {mode === 'focus' && (
        <div className="menu">
          {focusChoices.map((m) => (
            <button key={m} className={m === focusDefault ? 'primary' : ''} onClick={run(() => on.onFocus(task, m))}>{m} min</button>
          ))}
          <button onClick={close}>Cancel</button>
        </div>
      )}
      {mode === 'date' && (
        <div className="menu">
          <input type="date" value={date} min={addDays(today, 1)} onChange={(e) => setDate(e.target.value)} />
          <button className="primary" onClick={run(() => on.onPostpone(task, date))}>Move there</button>
          <button onClick={close}>Cancel</button>
        </div>
      )}
      {mode === 'split' && (
        <div className="menu column">
          <label className="field">Parts, one per line
            <textarea rows={4} value={parts} onChange={(e) => setParts(e.target.value)} placeholder={'Outline\nFirst draft\nReview'} />
          </label>
          <p className="muted small">Each part becomes a small task. Only the next part shows on Today.</p>
          <div className="chips end">
            <button onClick={close}>Cancel</button>
            <button className="primary" onClick={run(() => on.onSplit(task, parts.split('\n').filter((l) => l.trim()).map((title) => ({ title, size: 'small' }))))}>Split</button>
          </div>
        </div>
      )}
      {mode === 'edit' && edit && (
        <div className="menu column">
          <label className="field">Title<input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
          <div className="field">Size
            <div className="sizes">
              {['small', 'medium', 'big'].map((s) => (
                <button key={s} className={edit.size === s ? 'on' : ''} onClick={() => setEdit({ ...edit, size: s })}>{s}</button>
              ))}
            </div>
          </div>
          <label className="field">Minutes (empty = by size)<input inputMode="numeric" value={edit.minutes} onChange={(e) => setEdit({ ...edit, minutes: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={edit.important} onChange={(e) => setEdit({ ...edit, important: e.target.checked })} /> Important</label>
          <label className="field">Due date<input type="date" value={edit.due} onChange={(e) => setEdit({ ...edit, due: e.target.value })} /></label>
          <label className="field">Notes<textarea rows={2} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
          <div className="chips end">
            <button onClick={close}>Cancel</button>
            <button className="primary" onClick={run(() => on.onEdit(task, edit))}>Save</button>
          </div>
        </div>
      )}
    </li>
  );
}
