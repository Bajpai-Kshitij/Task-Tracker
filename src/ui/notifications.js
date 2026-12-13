// Schedules phone notifications for one profile (native only).
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { planNotifications, notificationId } from '../core/notify.js';
import { activeHabits } from '../core/habits/habits.js';
import { readTable } from '../core/store/tables.js';
import { REMINDERS_FILE } from '../core/sources.js';
import { readAway } from '../core/away.js';

const native = () => Capacitor.isNativePlatform();

export async function askNotificationPermission() {
  if (!native()) return false;
  const p = await LocalNotifications.checkPermissions();
  if (p.display === 'granted') return true;
  return (await LocalNotifications.requestPermissions()).display === 'granted';
}

/** Replaces this profile's scheduled notifications with a fresh plan. */
export async function scheduleProfileNotifications(store, rules, profile) {
  if (!native()) return;
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
  const habits = await activeHabits(store);
  const reminders = (await readTable(store, REMINDERS_FILE, [])).rows;
  const away = await readAway(store).catch(() => []);
  const plan = planNotifications({ profile, rules, habits, reminders, away });
  const { notifications: pending } = await LocalNotifications.getPending();
  const mine = pending.filter((n) => n.extra?.profile === profile && n.extra?.kind !== 'focus');
  if (mine.length) await LocalNotifications.cancel({ notifications: mine.map((n) => ({ id: n.id })) });
  if (plan.length) {
    await LocalNotifications.schedule({
      notifications: plan.map((n) => ({
        id: n.id, title: `${n.title} · ${profile}`, body: n.body,
        schedule: { at: n.at, allowWhileIdle: true }, extra: { profile },
      })),
    });
  }
}

/** One notification when a focus session ends; returns its id. */
export async function scheduleFocusEnd(task, endAt) {
  if (!native() || (await LocalNotifications.checkPermissions()).display !== 'granted') return null;
  const id = notificationId(`focus:${task.id}:${endAt}`);
  await LocalNotifications.schedule({
    notifications: [{ id, title: 'Focus done', body: task.title, schedule: { at: new Date(endAt), allowWhileIdle: true }, extra: { kind: 'focus' } }],
  });
  return id;
}

export async function cancelNotification(id) {
  if (native() && id) await LocalNotifications.cancel({ notifications: [{ id }] });
}
