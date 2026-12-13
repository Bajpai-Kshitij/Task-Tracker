process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { planNotifications, notificationId } from './notify.js';
import { rulesFrom } from './testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const habits = [{ id: 'h-1', name: 'Exercise', days: '', created: '2026-11-01' }, { id: 'h-2', name: 'Gym', days: 'Mon', created: '2026-11-01' }];
const local = (n) => `${n.at.getFullYear()}-${String(n.at.getMonth() + 1).padStart(2, '0')}-${String(n.at.getDate()).padStart(2, '0')} ${n.at.toTimeString().slice(0, 5)}`;

describe('planNotifications', () => {
  it('plans the evening habit prompt and 09:00 reminders for the next 7 days, future times only', () => {
    const now = new Date('2026-12-14T11:00:00Z'); // Mon 16:30 IST
    const reminders = [
      { title: 'Pay fee', on: '2026-12-14', done: '' }, // 09:00 today already passed
      { title: 'Renew licence', on: '2026-12-16', done: '' },
      { title: 'Done one', on: '2026-12-16', done: '2026-12-10' },
      { title: 'Far away', on: '2027-01-30', done: '' },
      { title: 'Bad date', on: 'soon', done: '' },
    ];
    const plan = planNotifications({ profile: 'personal', rules, habits, reminders, now });
    expect(plan.map((n) => [local(n), n.title, n.body])).toEqual([
      ['2026-12-14 22:00', 'Habits', 'Mark today: Exercise, Gym'],
      ['2026-12-15 22:00', 'Habits', 'Mark today: Exercise'],
      ['2026-12-16 09:00', 'Reminder', 'Renew licence'],
      ['2026-12-16 22:00', 'Habits', 'Mark today: Exercise'],
      ['2026-12-17 22:00', 'Habits', 'Mark today: Exercise'],
      ['2026-12-18 22:00', 'Habits', 'Mark today: Exercise'],
      ['2026-12-19 22:00', 'Habits', 'Mark today: Exercise'],
      ['2026-12-20 22:00', 'Habits', 'Mark today: Exercise'],
    ]);
    expect(plan.every((n) => n.profile === 'personal')).toBe(true);
  });

  it('gives each notification a stable positive 31-bit id, different per profile', () => {
    expect(notificationId('personal:habits:2026-12-14')).toBe(notificationId('personal:habits:2026-12-14'));
    expect(notificationId('personal:habits:2026-12-14')).not.toBe(notificationId('work:habits:2026-12-14'));
    expect(notificationId('x')).toBeGreaterThan(0);
    expect(notificationId('x')).toBeLessThan(2 ** 31);
  });

  it('plans nothing when there are no habits or reminders', () => {
    expect(planNotifications({ profile: 'work', rules, habits: [], reminders: [], now: new Date() })).toEqual([]);
  });
});

describe('notification settings', () => {
  const now = new Date('2026-12-14T11:00:00Z');
  const reminders = [{ title: 'Renew licence', on: '2026-12-16', done: '' }];
  it('use the reminder time from the rules, and can turn parts off', () => {
    const r = rulesFrom('notifications:\n  reminders_at: "07:30"\n  habits: false\n');
    expect(planNotifications({ profile: 'personal', rules: r, habits, reminders, now }).map((n) => [local(n), n.title])).toEqual([['2026-12-16 07:30', 'Reminder']]);
    const off = rulesFrom('notifications:\n  reminders_at: ""\n  habits: false\n');
    expect(planNotifications({ profile: 'personal', rules: off, habits, reminders, now })).toEqual([]);
  });
});
