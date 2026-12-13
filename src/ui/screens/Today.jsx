import { useEffect, useState } from 'react';
import { TaskRow } from '../components/TaskRow.jsx';
import { taskActions } from '../components/taskActions.js';
import { useDragToBox } from '../components/useDragToBox.js';
import { Capture } from './Capture.jsx';
import { FocusTimer, loadFocus, startFocus } from '../components/FocusTimer.jsx';
import { readHistory } from '../../core/lists/lists.js';
import { useToast } from '../useToast.js';
import { GridIcon, ListIcon, PlusIcon, ReviewIcon } from '../icons.jsx';

const VIEW_KEY = 'taskTracker.todayView';
const BOXES = [
  { q: 1, title: 'Do first', hint: 'important · urgent' },
  { q: 2, title: 'Schedule', hint: 'important · not urgent' },
  { q: 3, title: 'Quick', hint: 'not important · urgent' },
  { q: 4, title: 'Drop', hint: 'not important · not urgent' },
];
const OUTCOME = { done: '✓', dropped: 'dropped', missed: 'missed', split: 'split' };

function Section({ title, items, open = false, children }) {
  if (!items.length) return null;
  return (
    <details className="section" open={open}>
      <summary>{title} <span className="count">{items.length}</span></summary>
      {children}
    </details>
  );
}

function MatrixBoard({ tasks, row, onMove }) {
  const ref = useDragToBox(onMove);
  return (
    <div className="matrix" ref={ref}>
      {BOXES.map((b) => {
        const items = tasks.filter((t) => t.quadrant === b.q);
        return (
          <div key={b.q} className={`box q${b.q}`} data-q={b.q}>
            <div className="box-head"><b>{b.title}</b><span className="count">{items.length}</span></div>
            <div className="hint">{b.hint}</div>
            <ul className="tasks">{items.map((t) => row({ ...t, focus: false }))}</ul>
          </div>
        );
      })}
    </div>
  );
}

function History({ store, version }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { readHistory(store).then(setRows, () => setRows([])); }, [store, version]);
  if (!rows) return null;
  return (
    <Section title="Finished" items={rows}>
      <ul className="list">
        {rows.slice(0, 200).map((d) => (
          <li key={d.id + d.i} className="history-row">
            <span className="grow">{d.title}</span>
            <span className={`muted small ${d.outcome !== 'done' ? 'warn-text' : ''}`}>{OUTCOME[d.outcome] ?? d.outcome} · {d.done}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Today({ profile, data, error, busy, act }) {
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null);
  const [note, setNote] = useToast();
  const [focus, setFocus] = useState(loadFocus);
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || 'list');
  if (!data) return error ? <p className="error">{error}</p> : <p className="empty">Loading…</p>;

  const { plan, today, rules } = data;
  const on = {
    ...taskActions(act, { onAsk: (task, n) => setAsk({ task, n }), onNote: setNote }),
    onFocus: async (task, minutes) => setFocus(await startFocus(task, profile, minutes, rules.notifications.focus_end)),
  };
  const row = (t, kind = 'today') => (
    <TaskRow key={t.id} task={t} today={today} busy={busy} kind={kind}
      focusChoices={rules.focus.choices} focusDefault={rules.focus.default_minutes} {...on} />
  );
  const used = { small: 0, medium: 0, big: 0 };
  plan.today.forEach((t) => { used[t.size]++; });
  const { limit } = rules.day;
  const pickView = (v) => { localStorage.setItem(VIEW_KEY, v); setView(v); };
  const open = [...plan.today, ...plan.notToday];

  return (
    <section>
      <div className="toolbar">
        <span className="muted small">{today} · B {used.big}/{limit.big} · M {used.medium}/{limit.medium} · S {used.small}/{limit.small}</span>
        <div className="segmented">
          <button className={view === 'list' ? 'on' : ''} aria-label="Today list" onClick={() => pickView('list')}><ListIcon /></button>
          <button className={view === 'matrix' ? 'on' : ''} aria-label="Matrix" onClick={() => pickView('matrix')}><GridIcon /></button>
          <button className={view === 'all' ? 'on' : ''} aria-label="All tasks" onClick={() => pickView('all')}><ReviewIcon /></button>
        </div>
      </div>

      {focus && focus.profile === profile && (
        <FocusTimer session={focus} data={data} onEnd={(msg) => { setFocus(null); setNote(msg); }} />
      )}
      {data.rulesBroken && <p className="banner error">rules.yaml has mistakes; see Rules in the profile menu.</p>}
      {error && <p className="banner error">{error}</p>}
      {note && <p className="banner toast" onClick={() => setNote('')}>{note}</p>}
      {data.problems.length > 0 && (
        <details className="banner error"><summary>Some files need fixing ({data.problems.length})</summary>
          <ul>{data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}
      {ask && (
        <div className="card warn">
          <p>"{ask.task.title}" has been postponed {ask.n} times. Split it, give it a date, or drop it.</p>
          <div className="chips">
            <button onClick={() => setAsk(null)}>I'll split or schedule it</button>
            <button className="danger" onClick={async () => { await on.onDrop(ask.task); setAsk(null); }}>Drop it</button>
          </div>
        </div>
      )}

      {view === 'matrix' && (
        <>
          <p className="muted small">Hold a task, then drag it to another box.</p>
          <MatrixBoard tasks={open} row={row} onMove={(id, q) => on.onMove(open.find((t) => t.id === id), q)} />
        </>
      )}
      {view === 'list' && (
        <>
          {plan.today.length === 0 && <p className="empty">Nothing on Today. Tap + to add a task.</p>}
          <ul className="tasks">{plan.today.map((t) => row(t))}</ul>
          <Section title="Not today" items={plan.notToday}><ul className="tasks">{plan.notToday.map((t) => row(t))}</ul></Section>
          <Section title="Later" items={plan.later}>
            <ul className="tasks">{plan.later.map((t) => row({ ...t, notes: `from ${t.show_from}${t.notes ? ` · ${t.notes}` : ''}` }, 'later'))}</ul>
          </Section>
          <Section title="Paused" items={plan.paused}><ul className="tasks">{plan.paused.map((t) => row(t, 'paused'))}</ul></Section>
        </>
      )}
      {view === 'all' && (
        <>
          <Section title="Today" items={plan.today} open><ul className="tasks">{plan.today.map((t) => row(t))}</ul></Section>
          <Section title="Not today" items={plan.notToday} open><ul className="tasks">{plan.notToday.map((t) => row(t))}</ul></Section>
          <Section title="Later" items={plan.later} open>
            <ul className="tasks">{plan.later.map((t) => row({ ...t, notes: `from ${t.show_from}${t.notes ? ` · ${t.notes}` : ''}` }, 'later'))}</ul>
          </Section>
          <Section title="Paused" items={plan.paused} open><ul className="tasks">{plan.paused.map((t) => row(t, 'paused'))}</ul></Section>
          <History store={data.store} version={data.rows.length} />
        </>
      )}

      {adding
        ? <Capture profile={profile} data={data} act={act} onClose={() => setAdding(false)} />
        : <button className="fab" aria-label="Add task" onClick={() => setAdding(true)}><PlusIcon /></button>}
    </section>
  );
}
