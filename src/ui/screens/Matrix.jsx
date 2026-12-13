import { useState } from 'react';
import { TaskRow } from '../components/TaskRow.jsx';
import { taskActions } from '../components/taskActions.js';

const BOXES = [
  { q: 1, title: 'Do first', hint: 'important · urgent' },
  { q: 2, title: 'Schedule', hint: 'important · not urgent' },
  { q: 3, title: 'Quick / batch', hint: 'not important · urgent' },
  { q: 4, title: 'Drop', hint: 'not important · not urgent' },
];

export function Matrix({ data, error, busy, act }) {
  const [note, setNote] = useState('');
  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  const open = [...data.plan.today, ...data.plan.notToday];
  const on = taskActions(act, { onAsk: () => {}, onNote: setNote });
  return (
    <section>
      <p className="muted">Tap a task, then "Move to" to change its box. Urgent comes from due dates, or the flag you set.</p>
      {error && <p className="error">{error}</p>}
      {note && <p className="note" onClick={() => setNote('')}>{note}</p>}
      <div className="matrix">
        {BOXES.map((b) => {
          const items = open.filter((t) => t.quadrant === b.q);
          return (
            <div key={b.q} className={`box q${b.q}`}>
              <h3>Q{b.q} {b.title} <span className="muted">({items.length})</span></h3>
              <div className="muted">{b.hint}</div>
              <ul className="tasks">
                {items.map((t) => <TaskRow key={t.id} task={{ ...t, focus: false }} today={data.today} busy={busy} {...on} />)}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
