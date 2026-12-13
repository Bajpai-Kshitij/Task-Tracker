import { useCallback, useEffect, useRef, useState } from 'react';
import { activeHabits, addHabit, archiveHabit, markHabit, readLog, updateHabit } from '../../core/habits/habits.js';
import { reasonsBreakdown, unmarked, weekGrid, weeklyHistory } from '../../core/habits/stats.js';
import { addDays, weekday } from '../../core/localDate.js';
import { WEEKDAYS } from '../../core/rules/rules.js';

const SYMBOL = { done: '✓', na: 'N/A', missed: '✗' };
const nowHHMM = () => new Date().toTimeString().slice(0, 5);

function ReasonPicker({ rules, title, onPick, onClose }) {
  return (
    <div className="dialog">
      <p><b>{title}</b></p>
      <div className="chips">
        <button className="primary" onClick={() => onPick({ status: 'done' })}>✓ Done</button>
      </div>
      <p className="muted">Excused (N/A, not counted):</p>
      <div className="chips">{rules.habits.excused_reasons.map((r) => <button key={r} onClick={() => onPick({ reason: r })}>{r}</button>)}</div>
      <p className="muted">Missed (counts against you):</p>
      <div className="chips">{rules.habits.missed_reasons.map((r) => <button key={r} className="danger" onClick={() => onPick({ reason: r })}>{r}</button>)}</div>
      <div className="chips">
        <button onClick={() => onPick(null)}>Clear</button>
        {onClose && <button onClick={onClose}>Cancel</button>}
      </div>
    </div>
  );
}

function DaysPicker({ value, onChange }) {
  const set = new Set(value);
  return (
    <div className="sizes">
      {WEEKDAYS.map((d) => (
        <button key={d} className={set.size === 0 || set.has(d) ? 'on' : ''}
          onClick={() => { const next = new Set(set.size === 0 ? WEEKDAYS : set); next.has(d) ? next.delete(d) : next.add(d); onChange(next.size === 7 ? [] : WEEKDAYS.filter((x) => next.has(x))); }}>
          {d[0]}{d[1]}
        </button>
      ))}
    </div>
  );
}

function Cell({ cell, onTap, onHold }) {
  const timer = useRef(null);
  const held = useRef(false);
  if (cell.future) return <td className="cell future" />;
  if (!cell.scheduled) return <td className="cell rest">–</td>;
  const start = () => { held.current = false; timer.current = setTimeout(() => { held.current = true; onHold(); }, 500); };
  const end = () => { clearTimeout(timer.current); if (!held.current) onTap(); };
  return (
    <td className={`cell ${cell.status}`} title={cell.reason} onPointerDown={start} onPointerUp={end} onPointerLeave={() => clearTimeout(timer.current)}>
      {SYMBOL[cell.status] ?? ''}
    </td>
  );
}

export function Habits({ data, error: loadError }) {
  const [state, setState] = useState(null);
  const [picker, setPicker] = useState(null); // {habit, date}
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null);
  const [editing, setEditing] = useState(null);

  const reload = useCallback(async () => {
    if (!data) return;
    try {
      setState({ habits: await activeHabits(data.store), log: await readLog(data.store) });
    } catch (e) { setError(e.message); }
  }, [data]);
  useEffect(() => { reload(); }, [reload]);

  const run = async (fn) => {
    try { await fn(); setError(''); await reload(); return true; } catch (e) { setError(e.message); return false; }
  };

  if (!data || !state) return loadError ? <p className="error">{loadError}</p> : <p>Loading…</p>;
  const { store, rules, today } = data;
  const { habits, log } = state;
  const grid = weekGrid(habits, log, today, rules);
  const mark = (habit, date, mk) => run(() => markHabit(store, rules, habit.id, date, mk));

  const yesterday = addDays(today, -1);
  const toAsk = [
    ...unmarked(habits, log, yesterday).map((habit) => ({ habit, date: yesterday })),
    ...(nowHHMM() >= rules.habits.ask_reasons_at ? unmarked(habits, log, today).map((habit) => ({ habit, date: today })) : []),
  ];
  const reasons = reasonsBreakdown(log, addDays(today, -27), today);

  return (
    <section>
      {(error || loadError) && <p className="error">{error || loadError}</p>}

      {toAsk.length > 0 && !picker && (
        <div className="note">
          <p>{toAsk.length} habit{toAsk.length === 1 ? '' : 's'} not marked: {toAsk.map((a) => `${a.habit.name} (${a.date === today ? 'today' : 'yesterday'})`).join(', ')}</p>
          <button onClick={() => setPicker(toAsk[0])}>Mark now</button>
        </div>
      )}
      {picker && (
        <ReasonPicker rules={rules} title={`${picker.habit.name} · ${weekday(picker.date)} ${picker.date}`}
          onClose={() => setPicker(null)}
          onPick={async (mk) => { if (await mark(picker.habit, picker.date, mk)) setPicker(null); }} />
      )}

      <p className="muted">Week of {grid.weekStart}. Tap a day for ✓; tap again or hold for a reason.</p>
      {habits.length === 0 ? <p>No habits yet.</p> : (
        <div className="scroll">
          <table className="habits">
            <thead>
              <tr><th />{grid.dates.map((d) => <th key={d} className={d === today ? 'today' : ''}>{weekday(d)}<br />{d.slice(8)}</th>)}<th>%</th></tr>
            </thead>
            <tbody>
              {grid.rows.map((row) => (
                <tr key={row.habit.id}>
                  <th className="name" onClick={() => setEditing({ id: row.habit.id, name: row.habit.name, days: row.habit.days ? row.habit.days.split(' ') : [] })}>
                    {row.habit.name}{row.streak > 1 && <span className="muted"> · {row.streak}d</span>}
                  </th>
                  {row.cells.map((c) => (
                    <Cell key={c.date} cell={c}
                      onTap={() => (c.status ? setPicker({ habit: row.habit, date: c.date }) : mark(row.habit, c.date, { status: 'done' }))}
                      onHold={() => setPicker({ habit: row.habit, date: c.date })} />
                  ))}
                  <td className="pct">{row.score.pct ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="dialog">
          <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          <DaysPicker value={editing.days} onChange={(days) => setEditing({ ...editing, days })} />
          <div className="chips">
            <button className="primary" onClick={async () => { if (await run(() => updateHabit(store, editing.id, { name: editing.name, days: editing.days }))) setEditing(null); }}>Save</button>
            <button className="danger" onClick={async () => { if (await run(() => archiveHabit(store, editing.id))) setEditing(null); }}>Archive</button>
            <button onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}
      {adding ? (
        <div className="dialog">
          <input autoFocus placeholder="Habit name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
          <DaysPicker value={adding.days} onChange={(days) => setAdding({ ...adding, days })} />
          <div className="chips">
            <button className="primary" onClick={async () => { if (await run(() => addHabit(store, rules, adding))) setAdding(null); }}>Add</button>
            <button onClick={() => setAdding(null)}>Cancel</button>
          </div>
        </div>
      ) : <p><button onClick={() => setAdding({ name: '', days: [] })}>+ Add habit</button></p>}

      {habits.length > 0 && (
        <details>
          <summary>Last 12 weeks</summary>
          {habits.map((h) => (
            <div key={h.id} className="history">
              <div>{h.name}</div>
              <div className="bars">
                {weeklyHistory(h, log, today, rules, 12).map((w) => (
                  <span key={w.weekStart} title={`${w.weekStart}: ${w.pct ?? '–'}%`} className="bar" style={{ '--h': `${w.pct ?? 0}%`, opacity: w.pct === null ? 0.3 : 1 }} />
                ))}
              </div>
            </div>
          ))}
        </details>
      )}
      {reasons.length > 0 && (
        <details>
          <summary>Why days were skipped (last 4 weeks)</summary>
          <ul>{reasons.map((r) => <li key={r.status + r.reason}>{r.reason}: {r.count} <span className="muted">{r.status === 'na' ? '(excused)' : '(missed)'}</span></li>)}</ul>
        </details>
      )}
    </section>
  );
}
