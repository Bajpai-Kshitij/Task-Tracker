import { useState } from 'react';
import { addDays } from '../../core/localDate.js';

const Q_LABEL = { 1: 'Do first', 2: 'Schedule', 3: 'Quick', 4: 'Drop?' };
const SIZE_LABEL = { small: 'S', medium: 'M', big: 'B' };

export function Badges({ task }) {
  return (
    <span className="badges">
      <span className={`badge q${task.quadrant}`}>Q{task.quadrant}</span>
      <span className="badge">{SIZE_LABEL[task.size]}</span>
      {task.due && <span className={`badge ${task.overdue ? 'late' : ''}`}>{task.overdue ? 'overdue ' : 'due '}{task.due.slice(5)}</span>}
      {task.source !== 'manual' && task.source && <span className="badge soft">{task.source}</span>}
    </span>
  );
}

/**
 * One task with a tick box and a menu of actions.
 * @param {{task, today, busy, onDone, onPostpone, onPause, onResume, onDrop, onSplit, onMove, onEdit}} props
 */
export function TaskRow({ task, today, busy, paused, ...on }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(null); // 'date' | 'split' | 'edit'
  const [date, setDate] = useState(addDays(today, 1));
  const [parts, setParts] = useState('');
  const [edit, setEdit] = useState(null);

  const close = () => { setOpen(false); setMode(null); };
  const run = (fn) => async () => { await fn(); close(); };

  return (
    <li className={`task q${task.quadrant} ${task.focus ? 'focus' : ''}`} data-id={task.id} data-title={task.title} data-from={task.quadrant}>
      <div className="row">
        {!paused && <input type="checkbox" aria-label="Done" disabled={busy} onChange={() => on.onDone(task)} />}
        <div className="body" onClick={() => setOpen(!open)}>
          {task.focus && <div className="frog">Eat the frog: do this first</div>}
          <div className="title">{task.title}</div>
          <Badges task={task} />
          {task.notes && <div className="notes">{task.notes}</div>}
        </div>
      </div>
      {open && !mode && (
        <div className="menu">
          {paused ? (
            <button onClick={run(() => on.onResume(task))}>Resume</button>
          ) : (
            <>
              {on.onFocus && <button onClick={run(() => on.onFocus(task))}>Focus 25 min</button>}
              <button onClick={run(() => on.onPostpone(task, addDays(today, 1)))}>Tomorrow</button>
              <button onClick={() => setMode('date')}>Pick date</button>
              <button onClick={run(() => on.onPause(task))}>Pause</button>
              {task.source !== 'part' && <button onClick={() => setMode('split')}>Split</button>}
            </>
          )}
          <button onClick={() => { setEdit({ title: task.title, notes: task.notes, size: task.size, due: task.due }); setMode('edit'); }}>Edit</button>
          <button className="danger" onClick={run(() => on.onDrop(task))}>Drop</button>
          <div className="quadrants">
            Move to:{[1, 2, 3, 4].map((q) => (
              <button key={q} className={`q${q}`} disabled={q === task.quadrant} onClick={run(() => on.onMove(task, q))}>
                Q{q} {Q_LABEL[q]}
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === 'date' && (
        <div className="menu">
          <input type="date" value={date} min={addDays(today, 1)} onChange={(e) => setDate(e.target.value)} />
          <button onClick={run(() => on.onPostpone(task, date))}>Postpone</button>
          <button onClick={close}>Cancel</button>
        </div>
      )}
      {mode === 'split' && (
        <div className="menu column">
          <label>One part per line (each becomes a small task, shown one at a time):
            <textarea rows={4} value={parts} onChange={(e) => setParts(e.target.value)} />
          </label>
          <div>
            <button onClick={run(() => on.onSplit(task, parts.split('\n').filter((l) => l.trim()).map((title) => ({ title, size: 'small' }))))}>Split</button>
            <button onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      {mode === 'edit' && edit && (
        <div className="menu column">
          <input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
          <textarea rows={2} placeholder="Notes" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
          <div className="sizes">
            {['small', 'medium', 'big'].map((s) => (
              <button key={s} className={edit.size === s ? 'on' : ''} onClick={() => setEdit({ ...edit, size: s })}>{s}</button>
            ))}
          </div>
          <label>Due <input type="date" value={edit.due} onChange={(e) => setEdit({ ...edit, due: e.target.value })} /></label>
          <div>
            <button onClick={run(() => on.onEdit(task, edit))}>Save</button>
            <button onClick={close}>Cancel</button>
          </div>
        </div>
      )}
    </li>
  );
}
