// Loads one profile: rules, daily run and tasks. Re-runs when the app comes
// back to the front. `act` runs a change, then reloads.
import { useCallback, useEffect, useState } from 'react';
import { dailyRun } from '../core/dailyRun.js';
import { readTasks } from '../core/tasks/taskFiles.js';
import { planToday } from '../core/tasks/plan.js';
import { readAway } from '../core/away.js';
import { loadProfileRules } from './profileRules.js';
import { profileStore } from './profileStore.js';
import { scheduleProfileNotifications } from './notifications.js';

export function useProfile(folder, profile) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const store = profileStore(folder, profile);
      const { rules, errors } = await loadProfileRules(store, profile);
      const run = await dailyRun(store, rules);
      const { rows } = await readTasks(store);
      const away = await readAway(store).catch(() => []);
      setData({
        store, rules, rows, away, today: run.today, problems: run.problems, rulesBroken: errors.length > 0,
        plan: planToday(rows, run.today, rules, away),
      });
      setError('');
      scheduleProfileNotifications(store, rules, profile).catch(() => {}); // best effort
    } catch (e) {
      setError(e.message);
    }
  }, [folder, profile]);

  useEffect(() => {
    reload();
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  const act = useCallback(async (fn) => {
    setBusy(true);
    try {
      const result = await fn(data);
      await reload();
      return result;
    } catch (e) {
      setError(e.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [data, reload]);

  return { data, error, busy, reload, act, setError };
}
