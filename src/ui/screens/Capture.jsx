import { useState } from 'react';
import { addTask } from '../../core/tasks/actions.js';

export function Capture({ profile, data, act, onClose }) {
  const { rules } = data;
  const [form, setForm] = useState({
    title: '', important: rules.importance.default, urgent: false, size: rules.size.default, minutes: '', due: '', notes: '', from: '',
  });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function save(extra = {}) {
    const f = { ...form, ...extra };
    const notes = [profile === 'work' && f.from.trim() ? `From: ${f.from.trim()}` : '', f.notes.trim()].filter(Boolean).join(' · ');
    const ok = await act(({ store }) => addTask(store, rules, { ...f, notes }));
    if (ok) onClose();
  }

  return (
    <div className="sheet">
      <h3>New {profile} task</h3>
      <input autoFocus placeholder="What needs doing?" value={form.title} onChange={set('title')} />
      <div className="sizes">
        {['small', 'medium', 'big'].map((s) => (
          <button key={s} className={form.size === s ? 'on' : ''} onClick={() => setForm({ ...form, size: s })}>{s}</button>
        ))}
      </div>
      <label className="field">Minutes (optional; empty = {rules.time.minutes[form.size]} for {form.size})<input inputMode="numeric" value={form.minutes} onChange={set('minutes')} /></label>
      <label><input type="checkbox" checked={form.important} onChange={set('important')} /> Important</label>
      <label><input type="checkbox" checked={form.urgent} onChange={set('urgent')} /> Urgent</label>
      <label>Due <input type="date" value={form.due} onChange={set('due')} /></label>
      {profile === 'work' && <input placeholder="Asked by (optional)" value={form.from} onChange={set('from')} />}
      <textarea rows={2} placeholder="Notes (optional)" value={form.notes} onChange={set('notes')} />
      <div>
        <button className="primary" onClick={() => save()}>Add</button>{' '}
        <button title="Two-minute task: small, quick batch" onClick={() => save({ size: 'small', important: false, urgent: true })}>Add as quick</button>{' '}
        <button onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
