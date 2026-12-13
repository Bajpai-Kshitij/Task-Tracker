process.env.TZ = 'Asia/Kolkata';

import { describe, it, expect } from 'vitest';
import { dailyRun } from './dailyRun.js';
import { storeWith, rulesFrom, rowsOf, seqRandom } from './testing/fixtures.js';

// Tuesday 8 Dec 2026, 09:00 IST
const NOW = new Date('2026-12-08T03:30:00Z');
const rules = rulesFrom('day:\n  starts_at: "00:00"\n');
const run = (store, r = rules, now = NOW) => dailyRun(store, r, now, seqRandom());
const titles = (rows) => rows.map((r) => r.title);

describe('dailyRun: feeds', () => {
  it('adds the first open item of each feed, keeping commas in titles (old bug)', async () => {
    const store = await storeWith({
      'feeds/study.csv': 'id,title,done\n1,Arrays,2026-12-01\n2,"Trees, graphs and heaps",\n3,Tries,\n',
      'feeds/java.md': '# Java\n- [x] Streams\n- [ ] Generics\n- [ ] Records\n',
    });
    const result = await run(store);
    const tasks = await rowsOf(store, 'tasks.csv');
    expect(titles(tasks)).toEqual(['Generics', 'Trees, graphs and heaps']);
    expect(tasks.map((t) => [t.source, t.ref])).toEqual([['feed', 'java.md#Generics'], ['feed', 'study.csv#2']]);
    expect(tasks[0]).toMatchObject({ status: 'todo', important: 'true', size: 'medium', created: '2026-12-08' });
    expect(tasks[0].id).toMatch(/^t-[0-9a-z]{8}$/);
    expect(result.added).toHaveLength(2);
    expect(result.problems).toEqual([]);
  });

  it('reads old-style name/completed columns and uses the title as key when there is no id', async () => {
    const store = await storeWith({
      'feeds/old.csv': 'id,name,completed\n7,Heaps,2026-11-30\n8,Graphs,\n',
      'feeds/plain.csv': 'title\nOne\nTwo\n',
    });
    await run(store);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.ref)).toEqual(['old.csv#8', 'plain.csv#One']);
  });

  it('keeps per_day items open at once, only on the feed’s days', async () => {
    const store = await storeWith({
      'feeds/a.csv': 'title\nA1\nA2\nA3\n',
      'feeds/weekend.csv': 'title\nW1\n',
      'feeds/off.csv': 'title\nO1\n',
    });
    const r = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  a.csv: { per_day: 2 }\n  weekend.csv: { days: [Sat, Sun] }\n  off.csv: { per_day: 0 }\n');
    await run(store, r);
    expect(titles(await rowsOf(store, 'tasks.csv'))).toEqual(['A1', 'A2']);
  });

  it('ignores files that are not .csv or .md, and sub-folders', async () => {
    const store = await storeWith({ 'feeds/readme.txt': 'x', 'feeds/old/x.csv': 'title\nX\n' });
    await run(store);
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
  });

  it('stops when a feed is finished, or restarts from the oldest done item', async () => {
    const store = await storeWith({
      'feeds/stop.csv': 'title,done\nS1,2026-12-01\n',
      'feeds/loop.csv': 'title,done\nL1,2026-12-05\nL2,2026-12-02\nL3,2026-12-03\n',
      'feeds/loop.md': '- [x] M1\n- [x] M2\n',
    });
    const r = rulesFrom('day:\n  starts_at: "00:00"\nfeeds:\n  loop.csv: { when_finished: restart }\n  loop.md: { when_finished: restart }\n');
    await run(store, r);
    expect(titles(await rowsOf(store, 'tasks.csv'))).toEqual(['L2', 'M1']);
    expect(await store.readText('feeds/loop.md')).toBe('- [ ] M1\n- [ ] M2\n');
  });
});

describe('dailyRun: recurring and reminders', () => {
  it('adds recurring tasks that are due, by every-N-days, weekdays and end date', async () => {
    const store = await storeWith({
      'recurring.csv': [
        'title,every,days,end,important,size,last_done',
        'Water plants,1,,,,small,2026-12-07',
        'Clean desk,3,,,,,2026-12-06',
        'New habit,2,,,,,',
        'Ended,1,,2026-12-01,,,',
        'Gym,,Tue Thu,,false,big,',
        'Weekend call,,Sat,,,,',
      ].join('\n'),
    });
    await run(store);
    const tasks = await rowsOf(store, 'tasks.csv');
    expect(titles(tasks)).toEqual(['Water plants', 'New habit', 'Gym']);
    expect(tasks[2]).toMatchObject({ source: 'recurring', ref: 'recurring.csv#Gym', important: 'false', size: 'big' });
  });

  it('adds reminders on or after their date until done', async () => {
    const store = await storeWith({
      'reminders.csv': 'title,on,important,done\nRenew licence,2026-12-01,,\nPay fee,2026-12-08,,\nLater,2026-12-20,,\nOld,2026-11-01,,2026-11-02\n',
    });
    await run(store);
    expect(titles(await rowsOf(store, 'tasks.csv'))).toEqual(['Renew licence', 'Pay fee']);
  });

  it('keeps the same id in different files apart (old bug: one was dropped)', async () => {
    const store = await storeWith({
      'feeds/study.csv': 'id,title\n5,Study five\n',
      'reminders.csv': 'id,title,on\n5,Remind five,2026-12-01\n',
    });
    await run(store);
    expect(titles(await rowsOf(store, 'tasks.csv'))).toEqual(['Remind five', 'Study five']);
  });
});

describe('dailyRun: dates, repeat runs and problems', () => {
  it('uses the local date, not UTC (old bug), and respects starts_at', async () => {
    const files = { 'reminders.csv': 'title,on\nPay fee,2026-12-08\n' };
    const twoAmIst = new Date('2026-12-07T20:30:00Z'); // 02:00 IST, 8 Dec
    const a = await storeWith(files);
    expect((await run(a, rules, twoAmIst)).today).toBe('2026-12-08');
    expect(titles(await rowsOf(a, 'tasks.csv'))).toEqual(['Pay fee']);

    const b = await storeWith(files);
    expect((await run(b, rulesFrom(''), twoAmIst)).today).toBe('2026-12-07'); // default starts_at 04:00
    expect(await rowsOf(b, 'tasks.csv')).toEqual([]);
  });

  it('changes nothing when run twice on the same day', async () => {
    const store = await storeWith({
      'feeds/study.csv': 'title\nA\nB\n',
      'recurring.csv': 'title,every\nDaily,1\n',
      'reminders.csv': 'title,on\nR,2026-12-01\n',
    });
    await run(store);
    const before = await store.readText('tasks.csv');
    const second = await run(store);
    expect(second.added).toEqual([]);
    expect(await store.readText('tasks.csv')).toBe(before);
  });

  it('keeps tasks you added yourself and your own columns', async () => {
    const store = await storeWith({
      'tasks.csv': 'id,title,status,mine\nt-aaaaaaaa,"Call bank, branch",todo,x\n',
      'reminders.csv': 'title,on\nR,2026-12-01\n',
    });
    await run(store);
    const tasks = await rowsOf(store, 'tasks.csv');
    expect(tasks[0]).toMatchObject({ id: 't-aaaaaaaa', title: 'Call bank, branch', mine: 'x' });
    expect(titles(tasks)).toEqual(['Call bank, branch', 'R']);
  });

  it('reports broken files and carries on with the rest', async () => {
    const store = await storeWith({
      'feeds/bad.csv': 'title\n"never closed\n',
      'feeds/notitle.csv': 'topic\nX\n',
      'feeds/good.csv': 'title\nG\n',
      'recurring.csv': 'title,every\nTwice,2\nTwice,3\nOdd,soon\n',
    });
    const { problems } = await run(store);
    expect(problems).toEqual([
      'feeds/bad.csv: CSV has an unclosed quote',
      'feeds/notitle.csv: needs a "title" column',
      'recurring.csv row 3: "Twice" appears twice; give one an id column',
      'recurring.csv row 4: every must be a whole number of days',
    ]);
    expect(titles(await rowsOf(store, 'tasks.csv'))).toEqual(['Twice', 'G']);
  });
});

describe('dailyRun: automatic rules', () => {
  const at = (date) => new Date(`${date}T03:30:00Z`);

  it('pauses tasks that are neither important nor urgent after N days', async () => {
    const store = await storeWith({
      'tasks.csv': [
        'id,title,status,important,urgent,due,created',
        't-aaaaaaaa,Old q4,todo,false,,,2026-11-24',
        't-bbbbbbbb,New q4,todo,false,,,2026-11-25',
        't-cccccccc,Old but important,todo,true,,,2026-11-01',
        't-dddddddd,Old but due soon,todo,false,,2026-12-09,2026-11-01',
      ].join('\n'),
    });
    const { paused } = await run(store);
    expect(paused.map((t) => t.title)).toEqual(['Old q4']);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => t.status)).toEqual(['paused', 'todo', 'todo', 'todo']);
  });

  it('never pauses when pause_not_important_after_days is 0', async () => {
    const store = await storeWith({ 'tasks.csv': 'id,title,status,important,created\nt-aaaaaaaa,Old,todo,false,2026-01-01\n' });
    const r = rulesFrom('day:\n  starts_at: "00:00"\nautomatic:\n  pause_not_important_after_days: 0\n');
    expect((await run(store, r)).paused).toEqual([]);
  });

  it('keeps an unfinished repeating task open by default', async () => {
    const store = await storeWith({ 'recurring.csv': 'title,every\nWater plants,1\n' });
    await run(store);
    await run(store, rules, at('2026-12-09'));
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.created])).toEqual([['Water plants', '2026-12-08']]);
  });

  it('with carry_over_unfinished: false, records the old one as missed when the next is due', async () => {
    const r = rulesFrom('day:\n  starts_at: "00:00"\nautomatic:\n  carry_over_unfinished: false\n');
    const store = await storeWith({ 'recurring.csv': 'title,every\nWater plants,1\n' });
    await run(store, r);
    await run(store, r, at('2026-12-09'));
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.created])).toEqual([['Water plants', '2026-12-09']]);
    expect((await rowsOf(store, 'done.csv')).map((d) => [d.title, d.done, d.outcome])).toEqual([['Water plants', '2026-12-09', 'missed']]);
  });
});

describe('dailyRun: monthly, yearly, and due today', () => {
  const at = (date) => new Date(`${date}T03:30:00Z`);
  const titlesOn = async (files, date) => {
    const store = await storeWith(files);
    await run(store, rules, at(date));
    return (await rowsOf(store, 'tasks.csv')).map((t) => t.title);
  };

  it('repeats monthly on given days, using the last day for short months', async () => {
    const files = { 'recurring.csv': 'title,monthly\nPay rent,4\nMonth end,31\nTwice,1 15\n' };
    expect(await titlesOn(files, '2026-12-04')).toEqual(['Pay rent']);
    expect(await titlesOn(files, '2027-02-28')).toEqual(['Month end']);
    expect(await titlesOn(files, '2026-12-15')).toEqual(['Twice']);
    expect(await titlesOn(files, '2026-12-05')).toEqual([]);
  });

  it('repeats yearly on a date (29 Feb falls on 28 Feb in other years)', async () => {
    const files = { 'recurring.csv': 'title,yearly\nAsha birthday,12-08\nLeap,02-29\n' };
    expect(await titlesOn(files, '2026-12-08')).toEqual(['Asha birthday']);
    expect(await titlesOn(files, '2027-02-28')).toEqual(['Leap']);
    expect(await titlesOn(files, '2028-02-28')).toEqual([]);
  });

  it('does not add a monthly or yearly task twice on its day', async () => {
    const store = await storeWith({ 'recurring.csv': 'title,yearly,last_done\nB,12-08,2026-12-08\n' });
    await run(store, rules, at('2026-12-08'));
    expect(await rowsOf(store, 'tasks.csv')).toEqual([]);
  });

  it('rejects bad monthly or yearly values', async () => {
    const store = await storeWith({ 'recurring.csv': 'title,monthly,yearly\nA,32,\nB,,13-01\n' });
    expect((await run(store)).problems).toEqual([
      'recurring.csv row 2: monthly must be days of the month 1-31, e.g. "4" or "1 15"',
      'recurring.csv row 3: yearly must be a date like 12-25 (month-day)',
    ]);
  });

  it('makes reminders and repeating tasks due that day, small unless set', async () => {
    const store = await storeWith({
      'reminders.csv': 'title,on\nPay fee,2026-12-05\n',
      'recurring.csv': 'title,every,size\nWater plants,1,\nDeep clean,1,big\n',
    });
    await run(store);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.title, t.due, t.size])).toEqual([
      ['Water plants', '2026-12-08', 'small'], ['Deep clean', '2026-12-08', 'big'], ['Pay fee', '2026-12-05', 'small'],
    ]);
  });
});

describe('dailyRun: older tasks', () => {
  it('gives open repeating tasks and reminders without a due date the day they were added', async () => {
    const store = await storeWith({
      'tasks.csv': 'id,title,status,source,due,created\nt-1,Water plants,todo,recurring,,2026-12-06\nt-2,Pay fee,todo,reminder,,2026-12-07\nt-3,Mine,todo,manual,,2026-12-01\nt-4,Done,todo,recurring,2026-12-08,2026-12-08\n',
    });
    await run(store);
    expect((await rowsOf(store, 'tasks.csv')).map((t) => [t.id, t.due])).toEqual([['t-1', '2026-12-06'], ['t-2', '2026-12-07'], ['t-3', ''], ['t-4', '2026-12-08']]);
  });
});
