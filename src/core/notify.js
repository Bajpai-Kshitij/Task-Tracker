// Which phone notifications to schedule for the next days. The UI hands
// these to the LocalNotifications plugin; ids are stable, so re-planning
// replaces rather than duplicates.
import { addDays, toLocalDate } from './localDate.js';
import { isScheduled } from './habits/stats.js';
import { reminderOccursOn } from './sources.js';
import { awayOn } from './away.js';


/** Stable positive 31-bit id from a key (FNV-1a). */
export function notificationId(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h & 0x7fffffff) || 1;
}

function at(date, hhmm) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

const isDate = (s) => { try { addDays(s, 0); return true; } catch { return false; } };

/**
 * @returns {{id: number, title: string, body: string, at: Date, profile: string}[]}
 */
export function planNotifications({ profile, rules, habits, reminders, now = new Date(), days = 7, away = [] }) {
  const today = toLocalDate(now);
  const out = [];
  const add = (key, title, body, when) => {
    if (when > now) out.push({ id: notificationId(`${profile}:${key}`), title, body, at: when, profile });
  };
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    if (awayOn(away, date)) continue;
    const due = rules.notifications.habits ? habits.filter((h) => isScheduled(h, date)) : [];
    if (due.length) add(`habits:${date}`, 'Habits', `Mark today: ${due.map((h) => h.name).join(', ')}`, at(date, rules.habits.ask_reasons_at));
    for (const r of rules.notifications.reminders_at ? reminders : []) {
      const on = (r.on ?? '').trim();
      const repeat = (r.repeat ?? '').trim();
      if (!isDate(on)) continue;
      if (repeat ? !reminderOccursOn(repeat, on, date) || (r.last_done ?? '').trim() === date : (r.done ?? '').trim() || on !== date) continue;
      add(`reminder:${r.title}:${date}`, 'Reminder', r.title, at(date, rules.notifications.reminders_at));
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
