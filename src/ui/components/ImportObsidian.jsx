// Settings → one-time import from the old Obsidian vault into this profile.
import { useState } from 'react';
import { TaskFolder } from '../../native/taskFolder.js';
import { createFolderStore } from '../../native/folderStore.js';
import { applyImport, planImport } from '../../core/import/obsidian.js';
import { profileStore } from '../profileStore.js';
import { loadProfileRules } from '../profileRules.js';

export function ImportObsidian({ folder, profile }) {
  const [plan, setPlan] = useState(null);
  const [state, setState] = useState('');
  const [error, setError] = useState('');

  async function preview() {
    setError(''); setState('');
    try {
      const vault = await TaskFolder.pickFolder();
      setPlan({ vault, ...(await planImport(createFolderStore(TaskFolder, vault.uri), profileStore(folder, profile))) });
    } catch (e) { if (e.code !== 'CANCELLED') setError(e.message); }
  }

  async function confirm() {
    setError('');
    try {
      const target = profileStore(folder, profile);
      const { rules } = await loadProfileRules(target, profile);
      await applyImport(plan, target, rules);
      setPlan(null);
      setState('Imported. Open Today to see your tasks.');
    } catch (e) { setError(e.message); }
  }

  const c = plan?.counts;
  return (
    <div>
      <h2>Import from Obsidian</h2>
      <p className="muted">Pick your old vault folder. Only DailyTask/, Habits/Habit-Log.md, Habits/Habit-Stats.md, Listing/ and Remember/ are read; nothing else (not Passwords.md). Goes into the <b>{profile}</b> profile, once.</p>
      {!plan && <button onClick={preview}>Choose vault and preview</button>}
      {error && <p className="error">{error}</p>}
      {state && <p>{state}</p>}
      {plan && (
        <div className="dialog">
          <p>From <b>{plan.vault.name}</b> into <b>{profile}</b>:</p>
          <ul>
            <li>{c.tasks} open tasks, {c.paused} paused, {c.done} done</li>
            <li>{c.recurring} recurring, {c.reminders} reminders</li>
            {c.feeds.map((f) => <li key={f.file}>feed {f.file}: {f.items} items ({f.done} done)</li>)}
            <li>{c.habits} habits, {c.habitMarks} marks this week, {c.habitWeeks} archived weeks</li>
            <li>{c.notes} notes from Listing/ and Remember/</li>
          </ul>
          {plan.warnings.length > 0 && <ul className="muted">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <p className="muted">Existing files are kept; imported rows are added to them.</p>
          <button className="primary" onClick={confirm}>Import</button>{' '}
          <button onClick={() => setPlan(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
