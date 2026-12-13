import { useEffect, useState } from 'react';
import { TaskFolder } from '../../native/taskFolder.js';
import { createFolderStore } from '../../native/folderStore.js';
import { selfCheck } from '../../native/selfCheck.js';
import { DEFAULT_RULES_YAML, RULES_FILE } from '../../core/rules/rules.js';
import { setRuleValue } from '../../core/rules/edit.js';
import { askNotificationPermission, scheduleProfileNotifications } from '../notifications.js';
import { profileStore } from '../profileStore.js';
import { loadProfileRules } from '../profileRules.js';
import { profileLabel } from '../Shell.jsx';
import { useToast } from '../useToast.js';

function NotifyAndFocus({ folder, profile }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useToast();
  const store = profileStore(folder, profile);

  useEffect(() => {
    loadProfileRules(store, profile).then(({ rules }) => setForm({
      habits: rules.notifications.habits,
      habitTime: rules.habits.ask_reasons_at,
      reminders: rules.notifications.reminders_at !== '',
      reminderTime: rules.notifications.reminders_at || '09:00',
      focusEnd: rules.notifications.focus_end,
      minutes: String(rules.focus.default_minutes),
      choices: rules.focus.choices.join(', '),
    }), (e) => setError(e.message));
  }, [folder.uri, profile]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return error ? <p className="error">{error}</p> : null;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function save() {
    setError('');
    try {
      let text = (await store.readText(RULES_FILE)) ?? DEFAULT_RULES_YAML;
      const minutes = Number(form.minutes);
      const choices = form.choices.split(/[\s,]+/).filter(Boolean).map(Number);
      const changes = [
        [['notifications', 'habits'], form.habits],
        [['habits', 'ask_reasons_at'], form.habitTime],
        [['notifications', 'reminders_at'], form.reminders ? form.reminderTime : ''],
        [['notifications', 'focus_end'], form.focusEnd],
        [['focus', 'default_minutes'], minutes],
        [['focus', 'choices'], choices.includes(minutes) ? choices : [...choices, minutes].sort((a, b) => a - b)],
      ];
      for (const [path, value] of changes) text = setRuleValue(text, path, value);
      await store.writeText(RULES_FILE, text);
      const { rules } = await loadProfileRules(store, profile);
      await scheduleProfileNotifications(store, rules, profile).catch(() => {});
      setSaved('Saved to rules.yaml.');
    } catch (e) { setError(e.message); }
  }

  return (
    <div className="card">
      <h3>Notifications <span className="muted small">· {profileLabel(profile)}</span></h3>
      <label className="check"><input type="checkbox" checked={form.habits} onChange={set('habits')} /> Habit prompt at
        <input type="time" value={form.habitTime} onChange={set('habitTime')} disabled={!form.habits} /></label>
      <label className="check"><input type="checkbox" checked={form.reminders} onChange={set('reminders')} /> Reminders alert at
        <input type="time" value={form.reminderTime} onChange={set('reminderTime')} disabled={!form.reminders} /></label>
      <label className="check"><input type="checkbox" checked={form.focusEnd} onChange={set('focusEnd')} /> Alert when a focus session ends</label>
      <h3>Focus</h3>
      <label className="field">Default minutes<input inputMode="numeric" value={form.minutes} onChange={set('minutes')} /></label>
      <label className="field">Choices when starting (minutes)<input value={form.choices} onChange={set('choices')} placeholder="15, 25, 45, 60" /></label>
      {error && <p className="error">{error}</p>}
      {saved && <p className="toast-text">{saved}</p>}
      <div className="chips end">
        <button onClick={async () => setSaved((await askNotificationPermission()) ? 'Notifications allowed.' : 'Not allowed: turn them on in Android settings.')}>Allow notifications</button>
        <button className="primary" onClick={save}>Save</button>
      </div>
    </div>
  );
}

export function Settings({ folder, onFolder, profile }) {
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function choose() {
    setError('');
    try { onFolder(await TaskFolder.pickFolder()); setResults(null); } catch (e) { if (e.code !== 'CANCELLED') setError(e.message); }
  }

  async function check() {
    setError('');
    setBusy(true);
    try {
      const access = await TaskFolder.checkFolder({ uri: folder.uri });
      if (!access.ok) throw new Error('No read/write access to this folder. Choose it again.');
      setResults(await selfCheck(createFolderStore(TaskFolder, folder.uri)));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <section>
      <div className="card">
        <h3>Folder</h3>
        <p className="muted">{folder ? folder.name : 'No folder chosen'}</p>
        <div className="chips">
          <button className={folder ? '' : 'primary'} onClick={choose}>{folder ? 'Change folder' : 'Choose folder'}</button>
          {folder && <button onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check folder'}</button>}
        </div>
        {error && <p className="error">{error}</p>}
        {results && <ul>{results.map((r) => <li key={r.step}>{r.ok ? '✓' : '✗'} {r.step}{r.error ? ` — ${r.error}` : ''}</li>)}</ul>}
      </div>
      {folder && <NotifyAndFocus key={profile} folder={folder} profile={profile} />}
    </section>
  );
}
