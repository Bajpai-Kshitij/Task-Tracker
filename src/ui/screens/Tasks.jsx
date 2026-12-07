// Temporary task list for trying M3 on the phone; replaced by Today in M4.
import { useCallback, useEffect, useState } from 'react';
import { dailyRun } from '../../core/dailyRun.js';
import { completeTask } from '../../core/complete.js';
import { readTasks } from '../../core/tasks/taskFiles.js';
import { loadProfileRules } from '../profileRules.js';
import { profileStore } from '../profileStore.js';

export function Tasks({ folder, profile }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const store = profileStore(folder, profile);
      const { rules, errors } = await loadProfileRules(store, profile);
      const run = await dailyRun(store, rules);
      const { rows } = await readTasks(store);
      setView({
        store, rules, today: run.today, problems: run.problems, rulesBroken: errors.length > 0,
        visible: rows.filter((t) => !t.show_from || t.show_from <= run.today),
        later: rows.filter((t) => t.show_from && t.show_from > run.today).length,
      });
    } catch (e) {
      setError(e.message);
    }
  }, [folder, profile]);

  useEffect(() => {
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  async function tick(id) {
    setBusy(true);
    try {
      const res = await completeTask(view.store, view.rules, id);
      if (res.problems.length) setError(res.problems.join('\n'));
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!view) return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  return (
    <section>
      <p className="muted">{view.today} · {view.visible.length} open{view.later ? ` · ${view.later} revision${view.later === 1 ? '' : 's'} later` : ''}</p>
      {view.rulesBroken && <p className="error">rules.yaml has mistakes; see the Rules tab.</p>}
      {error && <p className="error">{error}</p>}
      {view.problems.length > 0 && (
        <div className="error"><p>Some files need fixing:</p><ul>{view.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
      )}
      {view.visible.length === 0 && <p>Nothing open. Add files to {profile}/feeds/, recurring.csv or reminders.csv.</p>}
      <ul className="tasks">
        {view.visible.map((t) => (
          <li key={t.id}>
            <label>
              <input type="checkbox" disabled={busy} onChange={() => tick(t.id)} />{' '}
              {t.title} <span className="muted">· {t.source}{t.important === 'false' ? ' · not important' : ''}</span>
            </label>
          </li>
        ))}
      </ul>
      <button onClick={refresh}>Refresh</button>
    </section>
  );
}
