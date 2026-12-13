import { useEffect, useState } from 'react';
import { weeklyReview } from '../../core/review.js';

const Q = { 1: 'Do first', 2: 'Schedule', 3: 'Quick', 4: 'Drop' };

export function Review({ data, error: loadError }) {
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const [which, setWhich] = useState('this');
  useEffect(() => {
    if (!data) return;
    weeklyReview(data.store, data.rules, new Date(), which).then(setReview, (e) => setError(e.message));
  }, [data, which]);
  if (!review) return (error || loadError) ? <p className="error">{error || loadError}</p> : <p>Loading…</p>;
  const r = review;
  return (
    <section className="review">
      <div className="toolbar">
        <div className="tabs">
          <button className={which === 'this' ? 'on' : ''} onClick={() => setWhich('this')}>This week</button>
          <button className={which === 'last' ? 'on' : ''} onClick={() => setWhich('last')}>Last week</button>
        </div>
        <span className="muted small">{r.week.from} → {r.week.to}</span>
      </div>
      <p className="muted small">What you finished in this week, what is waiting now, habits, lists and focus time.</p>

      <h3>Tasks</h3>
      <p>{r.tasks.done} done · {r.tasks.dropped} dropped · {r.tasks.missed} missed</p>

      <h3>Waiting now</h3>
      <p>{[1, 2, 3, 4].map((q) => `Q${q} ${Q[q]}: ${r.open[q]}`).join(' · ')} · paused: {r.open.paused}</p>
      {r.open[2] > 0 && <p className="muted">Plan your Q2 tasks: give the important ones a day this week.</p>}
      {r.open[4] > 0 && <p className="muted">Q4 tasks are neither important nor urgent: drop what you can.</p>}
      {r.mostPostponed.length > 0 && (
        <>
          <p>Postponed most:</p>
          <ul>{r.mostPostponed.map((t) => <li key={t.title}>{t.title} ({t.postponed}×): split, schedule or drop it</li>)}</ul>
        </>
      )}

      <h3>Habits</h3>
      {r.habits.length === 0 ? <p className="muted">No habits.</p> : (
        <ul>{r.habits.map((h) => <li key={h.name}>{h.name}: {h.pct ?? '–'}% <span className="muted">({h.done} done, {h.na} N/A, {h.missed} missed)</span></li>)}</ul>
      )}
      {r.reasons.length > 0 && (
        <>
          <p>Reasons given:</p>
          <ul>{r.reasons.map((x) => <li key={x.status + x.reason}>{x.reason}: {x.count} <span className="muted">{x.status === 'na' ? '(excused)' : '(missed)'}</span></li>)}</ul>
        </>
      )}

      <h3>Feeds</h3>
      {r.feeds.length === 0 ? <p className="muted">No feeds.</p> : (
        <ul>{r.feeds.map((f) => <li key={f.file}>{f.file}: {f.done}/{f.total} <progress value={f.done} max={f.total || 1} /></li>)}</ul>
      )}

      <h3>Focus</h3>
      <p>{r.focus.minutes} min{r.focus.byTask.length ? ` · most on ${r.focus.byTask[0].title} (${r.focus.byTask[0].minutes} min)` : ''}</p>
    </section>
  );
}
