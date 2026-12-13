import { useEffect, useState } from 'react';
import { TaskFolder } from '../../native/taskFolder.js';
import { createFolderStore } from '../../native/folderStore.js';
import { selfCheck } from '../../native/selfCheck.js';
import { DEFAULT_RULES_YAML, RULES_FILE, WEEKDAYS } from '../../core/rules/rules.js';
import { deleteAway, readAway, saveAway } from '../../core/away.js';
import { PROFILES } from '../profileStore.js';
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

function TimeBudget({ folder, profile }) {
  const store = profileStore(folder, profile);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useToast();
  const [error, setError] = useState('');
  useEffect(() => {
    loadProfileRules(store, profile).then(({ rules }) => setForm({
      plan: rules.day.plan,
      minutes: Object.fromEntries(Object.entries(rules.time.minutes).map(([k, v]) => [k, String(v)])),
      budget: Object.fromEntries(Object.entries(rules.time.budget).map(([k, v]) => [k, String(v / 60)])),
    }), (e) => setError(e.message));
  }, [folder.uri, profile]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!form) return error ? <p className="error">{error}</p> : null;

  async function save() {
    setError('');
    try {
      let text = (await store.readText(RULES_FILE)) ?? DEFAULT_RULES_YAML;
      const minutes = Object.fromEntries(Object.entries(form.minutes).map(([k, v]) => [k, parseInt(v, 10)]));
      const budget = Object.fromEntries(WEEKDAYS.map((d) => [d, Math.round((parseFloat(form.budget[d]) || 0) * 60)]));
      text = setRuleValue(text, ['day', 'plan'], form.plan);
      text = setRuleValue(text, ['time', 'minutes'], minutes);
      text = setRuleValue(text, ['time', 'budget'], budget);
      await store.writeText(RULES_FILE, text);
      await loadProfileRules(store, profile);
      setMsg('Saved. Today will refill with the new times.');
    } catch (e) { setError(e.message); }
  }
  const setMin = (k) => (e) => setForm({ ...form, minutes: { ...form.minutes, [k]: e.target.value } });
  const setDay = (d) => (e) => setForm({ ...form, budget: { ...form.budget, [d]: e.target.value } });

  return (
    <div className="card">
      <h3>Time <span className="muted small">· {profileLabel(profile)}</span></h3>
      <div className="tabs">
        <button className={form.plan === 'budget' ? 'on' : ''} onClick={() => setForm({ ...form, plan: 'budget' })}>By time</button>
        <button className={form.plan === 'sizes' ? 'on' : ''} onClick={() => setForm({ ...form, plan: 'sizes' })}>1-3-5 rule</button>
      </div>
      {form.plan === 'budget' && (
        <>
          <p className="muted small">Hours for this profile on each day. Today fills in Do first → Schedule → Quick order until they are used.</p>
          <div className="week-grid">
            {WEEKDAYS.map((d) => <label key={d}>{d}<input inputMode="decimal" value={form.budget[d]} onChange={setDay(d)} /></label>)}
          </div>
          <p className="muted small">Minutes for a task of each size (a task's own minutes win).</p>
          <div className="week-grid three">
            {['small', 'medium', 'big'].map((k) => <label key={k}>{k}<input inputMode="numeric" value={form.minutes[k]} onChange={setMin(k)} /></label>)}
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {msg && <p className="toast-text">{msg}</p>}
      <div className="chips end"><button className="primary" onClick={save}>Save</button></div>
    </div>
  );
}

function Away({ folder, profile }) {
  const store = profileStore(folder, profile);
  const other = PROFILES.find((p) => p !== profile);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ from: '', to: '', note: '', both: true });
  const [error, setError] = useState('');
  const reload = () => readAway(store).then(setRows, (e) => setError(e.message));
  useEffect(() => { reload(); }, [folder.uri, profile]); // eslint-disable-line react-hooks/exhaustive-deps
  async function add() {
    setError('');
    try {
      await saveAway(store, null, form);
      if (form.both) await saveAway(profileStore(folder, other), null, form);
      setForm({ from: '', to: '', note: '', both: form.both });
      reload();
    } catch (e) { setError(e.message); }
  }
  return (
    <div className="card">
      <h3>Away <span className="muted small">· {profileLabel(profile)}</span></h3>
      <p className="muted small">Vacation or leave: no tasks, no habits due, no alerts on these days.</p>
      <ul className="list">
        {rows.map((r, i) => (
          <li key={i} className="item-row">
            <span className="grow">{r.from} → {r.to}{r.note && <span className="muted"> · {r.note}</span>}</span>
            <button className="icon-btn small" aria-label="Delete" onClick={async () => { await deleteAway(store, i); reload(); }}>✕</button>
          </li>
        ))}
        {rows.length === 0 && <li className="muted">No away days.</li>}
      </ul>
      <div className="week-grid two">
        <label>From<input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
        <label>To<input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
      </div>
      <input placeholder="Note (optional), e.g. Goa trip" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      <label className="check"><input type="checkbox" checked={form.both} onChange={(e) => setForm({ ...form, both: e.target.checked })} /> Also for {profileLabel(other)}</label>
      {error && <p className="error">{error}</p>}
      <div className="chips end"><button className="primary" disabled={!form.from || !form.to} onClick={add}>Add</button></div>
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
      {folder && <TimeBudget key={`t${profile}`} folder={folder} profile={profile} />}
      {folder && <Away key={`a${profile}`} folder={folder} profile={profile} />}
      {folder && <NotifyAndFocus key={profile} folder={folder} profile={profile} />}
    </section>
  );
}
