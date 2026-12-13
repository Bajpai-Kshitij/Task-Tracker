process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { readAway, saveAway, deleteAway, awayOn } from './away.js';
import { dailyRun } from './dailyRun.js';
import { planNotifications } from './notify.js';
import { score, streak, unmarked } from './habits/stats.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from './testing/fixtures.js';

const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const at = (date) => new Date(`${date}T03:30:00Z`);

describe('away periods', () => {
  it('are saved, checked and sorted', async () => {
    const store = await storeWith({});
    await saveAway(store, null, { from: '2026-12-20', to: '2026-12-27', note: 'Goa' });
    await saveAway(store, null, { from: '2026-12-01', to: '2026-12-02', note: '' });
    expect(await readAway(store)).toEqual([
      { from: '2026-12-01', to: '2026-12-02', note: '' }, { from: '2026-12-20', to: '2026-12-27', note: 'Goa' },
    ]);
    await expect(saveAway(store, null, { from: '2026-12-10', to: '2026-12-09' })).rejects.toThrow(/before/);
    await deleteAway(store, 0);
    expect((await readAway(store)).map((a) => a.note)).toEqual(['Goa']);
  });

  it('awayOn finds the period covering a date', () => {
    const ranges = [{ from: '2026-12-20', to: '2026-12-27', note: 'Goa' }];
    expect(awayOn(ranges, '2026-12-20')).toEqual(ranges[0]);
    expect(awayOn(ranges, '2026-12-28')).toBeNull();
  });

  it('stop the daily run from adding anything', async () => {
    const store = await storeWith({
      'away.csv': 'from,to,note\n2026-12-07,2026-12-09,Goa\n',
      'recurring.csv': 'title,every\nWater plants,1\n',
      'reminders.csv': 'title,on\nPay fee,2026-12-08\n',
      'feeds/s.csv': 'title\nA\n',
    });
    const r = await dailyRun(store, rules, at('2026-12-08'), seqRandom());
    expect(r.added).toEqual([]);
    expect(r.away).toMatchObject({ note: 'Goa' });
    await dailyRun(store, rules, at('2026-12-10'), seqRandom());
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.title)).toEqual(['Water plants', 'Pay fee', 'A']);
  });

  it('are not habit days: not scored, not missed, streak goes on', () => {
    const h = { id: 'h-1', name: 'Run', days: '', created: '2026-11-01' };
    const away = [{ from: '2026-12-08', to: '2026-12-09', note: '' }];
    const log = [{ date: '2026-12-07', habit: 'h-1', status: 'done', reason: '' }];
    expect(score(h, log, '2026-12-07', '2026-12-13', '2026-12-10', away)).toMatchObject({ scheduled: 1, done: 1, missed: 0, pct: 100 });
    expect(streak(h, log, '2026-12-10', away)).toBe(1);
    expect(unmarked([h], log, '2026-12-08', away)).toEqual([]);
  });

  it('silence habit and reminder alerts', () => {
    const habits = [{ id: 'h-1', name: 'Run', days: '', created: '2026-11-01' }];
    const reminders = [{ title: 'Pay fee', on: '2026-12-16', done: '' }];
    const plan = planNotifications({
      profile: 'personal', rules, habits, reminders, now: new Date('2026-12-14T11:00:00Z'),
      away: [{ from: '2026-12-15', to: '2026-12-20', note: '' }],
    });
    expect(plan.map((n) => n.at.getDate())).toEqual([14]);
  });
});
