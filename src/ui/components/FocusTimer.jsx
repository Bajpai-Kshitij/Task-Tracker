// A 25-minute focus session on one task. The end time is kept in
// localStorage, so the timer survives the app being closed.
import { useEffect, useState } from 'react';
import { logFocus } from '../../core/focus.js';
import { cancelNotification, scheduleFocusEnd } from '../notifications.js';

const KEY = 'taskTracker.focus';

export const loadFocus = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

export async function startFocus(task, profile, minutes, alert = true) {
  const startedAt = Date.now();
  const endAt = startedAt + minutes * 60 * 1000;
  const notifyId = alert ? await scheduleFocusEnd(task, endAt).catch(() => null) : null;
  const session = { task: { id: task.id, title: task.title }, profile, minutes, startedAt, endAt, notifyId };
  localStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export function FocusTimer({ session, data, onEnd }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const finish = async (stopped) => {
    localStorage.removeItem(KEY);
    if (stopped) await cancelNotification(session.notifyId).catch(() => {});
    const minutes = (Math.min(Date.now(), session.endAt) - session.startedAt) / 60000;
    if (minutes >= 0.5) await logFocus(data.store, data.rules, session.task, minutes);
    onEnd(stopped ? `Logged ${Math.max(1, Math.round(minutes))} min on "${session.task.title}".` : `Focus done: ${session.minutes ?? 25} min on "${session.task.title}".`);
  };

  const left = Math.max(0, session.endAt - now);
  useEffect(() => { if (left === 0) finish(false); }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const mm = String(Math.floor(left / 60000)).padStart(2, '0');
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  return (
    <div className="focusbar">
      <span>Focus · {session.task.title}</span>
      <b>{mm}:{ss}</b>
      <button onClick={() => finish(true)}>Stop</button>
    </div>
  );
}
