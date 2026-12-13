import { useState } from 'react';
import { TaskRow } from '../components/TaskRow.jsx';
import { taskActions } from '../components/taskActions.js';
import { Capture } from './Capture.jsx';
import { FocusTimer, loadFocus, startFocus } from '../components/FocusTimer.jsx';

function Section({ title, items, children, open = false }) {
  if (!items.length) return null;
  return (
    <details open={open}>
      <summary>{title} ({items.length})</summary>
      {children}
    </details>
  );
}

export function Today({ profile, data, error, busy, act }) {
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null);
  const [note, setNote] = useState('');
  const [focus, setFocus] = useState(loadFocus);
  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>;

  const { plan, today, rules } = data;
  const on = {
    ...taskActions(act, { onAsk: (task, n) => setAsk({ task, n }), onNote: setNote }),
    onFocus: async (task) => setFocus(await startFocus(task, profile)),
  };
  const row = (t, extra = {}) => <TaskRow key={t.id} task={t} today={today} busy={busy} {...on} {...extra} />;
  const used = { small: 0, medium: 0, big: 0 };
  plan.today.forEach((t) => { used[t.size]++; });
  const { limit } = rules.day;

  return (
    <section>
      <p className="muted">
        {today} · big {used.big}/{limit.big} · medium {used.medium}/{limit.medium} · small {used.small}/{limit.small}
      </p>
      {focus && focus.profile === profile && (
        <FocusTimer session={focus} data={data} onEnd={(msg) => { setFocus(null); setNote(msg); }} />
      )}
      {data.rulesBroken && <p className="error">rules.yaml has mistakes; see the Rules tab.</p>}
      {error && <p className="error">{error}</p>}
      {note && <p className="note" onClick={() => setNote('')}>{note}</p>}
      {data.problems.length > 0 && (
        <details className="error"><summary>Some files need fixing ({data.problems.length})</summary>
          <ul>{data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}
      {ask && (
        <div className="dialog">
          <p>"{ask.task.title}" has been postponed {ask.n} times. What now?</p>
          <p className="muted">Split it into smaller parts, make it important with a due date, or drop it.</p>
          <button onClick={() => setAsk(null)}>Split or schedule (use its menu)</button>{' '}
          <button className="danger" onClick={async () => { await on.onDrop(ask.task); setAsk(null); }}>Drop it</button>
        </div>
      )}

      {plan.today.length === 0 && <p>Nothing on Today. Add a task, or put files in {profile}/feeds/.</p>}
      <ul className="tasks">{plan.today.map((t) => row(t))}</ul>

      <Section title="Not today" items={plan.notToday}><ul className="tasks">{plan.notToday.map((t) => row(t))}</ul></Section>
      <Section title="Later" items={plan.later}>
        <ul className="tasks">{plan.later.map((t) => row({ ...t, notes: `from ${t.show_from}${t.notes ? ` · ${t.notes}` : ''}` }))}</ul>
      </Section>
      <Section title="Paused" items={plan.paused}><ul className="tasks">{plan.paused.map((t) => row(t, { paused: true }))}</ul></Section>

      {adding
        ? <Capture profile={profile} data={data} act={act} onClose={() => setAdding(false)} />
        : <button className="fab" aria-label="Add task" onClick={() => setAdding(true)}>+</button>}
    </section>
  );
}
