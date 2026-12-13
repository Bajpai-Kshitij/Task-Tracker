process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { dailyRun } from './dailyRun.js';
import { completeTask } from './complete.js';
import { planNotifications } from './notify.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from './testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const at = (date) => new Date(`${date}T03:30:00Z`);
const titlesOn = async (files, date) => {
  const store = await storeWith(files);
  await dailyRun(store, rules, at(date), seqRandom());
  return (await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.due]);
};

describe('repeating reminders', () => {
  const files = {
    'reminders.csv': [
      'title,on,repeat',
      "Asha's birthday,1990-03-14,yearly",
      'Pay rent,2026-01-31,monthly',
      'Team call,2026-12-07,weekly',
      'Once,2026-12-01,',
    ].join('\n'),
  };

  it('come back every year, month or week from their start date, due that day', async () => {
    expect(await titlesOn(files, '2027-03-14')).toEqual([["Asha's birthday", '2027-03-14'], ['Once', '2026-12-01']]);
    expect(await titlesOn(files, '2027-02-28')).toEqual([['Pay rent', '2027-02-28'], ['Once', '2026-12-01']]);
    expect(await titlesOn(files, '2026-12-14')).toEqual([['Team call', '2026-12-14'], ['Once', '2026-12-01']]);
  });

  it('do not start before their first date', async () => {
    expect(await titlesOn({ 'reminders.csv': 'title,on,repeat\nWeekly,2027-01-04,weekly\n' }, '2026-12-14')).toEqual([]);
  });

  it('record last_done when done, so they come back next time but not twice the same day', async () => {
    const store = await storeWith({ 'reminders.csv': "title,on,repeat\nAsha's birthday,1990-12-08,yearly\n" });
    const random = seqRandom();
    await dailyRun(store, rules, at('2026-12-08'), random);
    await completeTask(store, rules, (await rowsOf(store, 'tasks.csv'))[0].id, at('2026-12-08'), random);
    expect(await rowsOf(store, 'reminders.csv')).toEqual([{ title: "Asha's birthday", on: '1990-12-08', repeat: 'yearly', last_done: '2026-12-08' }]);
    await dailyRun(store, rules, at('2026-12-08'), random);
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
    await dailyRun(store, rules, at('2027-12-08'), random);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.title)).toEqual(["Asha's birthday"]);
  });

  it('reject an unknown repeat', async () => {
    const store = await storeWith({ 'reminders.csv': 'title,on,repeat\nX,2026-12-01,daily\n' });
    expect((await dailyRun(store, rules, at('2026-12-08'), seqRandom())).problems).toEqual([
      'reminders.csv row 2: repeat must be yearly, monthly or weekly (or empty for once)',
    ]);
  });

  it('alert on each coming occurrence', () => {
    const plan = planNotifications({
      profile: 'personal', rules, habits: [], now: new Date('2026-12-14T01:00:00Z'),
      reminders: [{ title: "Ravi's birthday", on: '1985-12-16', repeat: 'yearly', done: '' }, { title: 'Weekly', on: '2026-12-01', repeat: 'weekly', done: '' }],
    });
    expect(plan.map((n) => [n.at.getDate(), n.body])).toEqual([[15, 'Weekly'], [16, "Ravi's birthday"]]);
  });
});
