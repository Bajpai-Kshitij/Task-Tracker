import { describe, it, expect } from 'vitest';
import { classify, planToday } from './plan.js';
import { rulesFrom } from '../testing/fixtures.js';

const TODAY = '2026-12-08';
const rules = rulesFrom('day:\n  plan: sizes\n');
let n = 0;
const task = (fields) => ({
  id: `t-${String(n++).padStart(8, '0')}`, title: fields.title ?? `task ${n}`, status: 'todo',
  important: 'true', urgent: '', due: '', show_from: '', size: 'medium', source: 'manual',
  ref: '', parent: '', created: '2026-12-01', postponed: '', notes: '', ...fields,
});
const titles = (list) => list.map((t) => t.title);

describe('classify (Eisenhower)', () => {
  it('puts tasks in quadrants from importance and urgency', () => {
    expect(classify(task({ due: '2026-12-10' }), TODAY, rules)).toMatchObject({ quadrant: 1, urgent: true, overdue: false });
    expect(classify(task({ due: '2026-12-11' }), TODAY, rules)).toMatchObject({ quadrant: 2, urgent: false });
    expect(classify(task({ important: 'false', urgent: 'true' }), TODAY, rules)).toMatchObject({ quadrant: 3 });
    expect(classify(task({ important: 'false' }), TODAY, rules)).toMatchObject({ quadrant: 4 });
  });

  it('treats overdue as urgent and the urgency window as configurable', () => {
    expect(classify(task({ due: '2026-12-01' }), TODAY, rules)).toMatchObject({ quadrant: 1, overdue: true });
    const strict = rulesFrom('day:\n  plan: sizes\n  urgent_within_days: 0\n');
    expect(classify(task({ due: TODAY }), TODAY, strict).urgent).toBe(true);
    expect(classify(task({ due: '2026-12-09' }), TODAY, strict).urgent).toBe(false);
  });

  it('uses the rules default when important is blank', () => {
    const notByDefault = rulesFrom('day:\n  plan: sizes\nimportance:\n  default: false\n');
    expect(classify(task({ important: '' }), TODAY, notByDefault).quadrant).toBe(4);
  });
});

describe('planToday (1-3-5 rule)', () => {
  it('fills Today with at most 1 big, 3 medium and 5 small; the rest wait', () => {
    const tasks = [
      task({ title: 'B1', size: 'big', due: TODAY }), task({ title: 'B2', size: 'big', due: TODAY }),
      ...['M1', 'M2', 'M3', 'M4'].map((title) => task({ title })),
      ...['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map((title) => task({ title, size: 'small' })),
    ];
    const plan = planToday(tasks, TODAY, rules);
    expect(titles(plan.today)).toEqual(['B1', 'M1', 'M2', 'M3', 'S1', 'S2', 'S3', 'S4', 'S5']);
    expect(titles(plan.notToday)).toEqual(['B2', 'M4', 'S6']);
  });

  it('orders by quadrant, overdue first, then due date', () => {
    const tasks = [
      task({ title: 'Q3', important: 'false', urgent: 'true' }),
      task({ title: 'Q2' }),
      task({ title: 'Q1 due', due: '2026-12-09' }),
      task({ title: 'Q1 overdue', due: '2026-12-02' }),
    ].map((t) => ({ ...t, size: 'small' })); // all fit, so only order matters
    expect(titles(planToday(tasks, TODAY, rules).today)).toEqual(['Q1 overdue', 'Q1 due', 'Q2', 'Q3']);
  });

  it('never puts quadrant 4 on Today', () => {
    const plan = planToday([task({ title: 'Q4', important: 'false', size: 'small' })], TODAY, rules);
    expect(plan.today).toEqual([]);
    expect(titles(plan.notToday)).toEqual(['Q4']);
  });

  it('puts the biggest important task first as the focus ("eat the frog")', () => {
    const tasks = [task({ title: 'small one', size: 'small', due: TODAY }), task({ title: 'frog', size: 'big' })];
    const plan = planToday(tasks, TODAY, rules);
    expect(titles(plan.today)).toEqual(['frog', 'small one']);
    expect(plan.today[0].focus).toBe(true);
    expect(plan.today[1].focus).toBe(false);
  });

  it('keeps future, paused and split tasks off Today; shows only the next part of a split task', () => {
    const parent = task({ title: 'Big job', status: 'split', size: 'big' });
    const tasks = [
      task({ title: 'later', show_from: '2026-12-09' }),
      task({ title: 'today revision', show_from: TODAY, size: 'small' }),
      task({ title: 'paused', status: 'paused' }),
      parent,
      task({ title: 'part 1', parent: parent.id, source: 'part', size: 'small' }),
      task({ title: 'part 2', parent: parent.id, source: 'part', size: 'small' }),
    ];
    const plan = planToday(tasks, TODAY, rules);
    expect(titles(plan.today)).toEqual(['today revision', 'part 1']);
    expect(titles(plan.later)).toEqual(['later']);
    expect(titles(plan.paused)).toEqual(['paused']);
  });

  it('treats a missing or odd size as the default size', () => {
    const plan = planToday([task({ title: 'x', size: '' }), task({ title: 'y', size: 'huge' })], TODAY, rules);
    expect(plan.today.map((t) => t.size)).toEqual(['medium', 'medium']);
  });
});

describe('planToday (time budget)', () => {
  const budget = rulesFrom('time:\n  minutes: { small: 15, medium: 45, big: 90 }\n  budget: { Mon: 60, Tue: 120, Wed: 0, Thu: 60, Fri: 60, Sat: 240, Sun: 240 }\n');
  // 2026-12-08 is a Tuesday: 120 minutes

  it('fills Today in matrix order until the day\'s minutes are used', () => {
    const tasks = [
      task({ title: 'Q2 big', size: 'big' }),
      task({ title: 'Q1 medium', due: TODAY }),
      task({ title: 'Q2 small', size: 'small' }),
      task({ title: 'Q3 small', size: 'small', important: 'false', urgent: 'true' }),
    ];
    const plan = planToday(tasks, TODAY, budget);
    expect(titles(plan.today).sort()).toEqual(['Q1 medium', 'Q2 small', 'Q3 small']);
    expect(titles(plan.notToday)).toEqual(['Q2 big']);
    expect(plan.minutes).toEqual({ used: 75, budget: 120 });
  });

  it('uses a task\'s own minutes over its size', () => {
    const plan = planToday([task({ title: 'Long read', size: 'small', minutes: '100' }), task({ title: 'Other', size: 'small' })], TODAY, budget);
    expect(plan.minutes.used).toBe(115);
  });

  it('still shows one task when the first is bigger than the whole day', () => {
    const plan = planToday([task({ title: 'Huge', minutes: '300', due: TODAY }), task({ title: 'Next', size: 'small' })], TODAY, budget);
    expect(titles(plan.today)).toEqual(['Huge']);
  });

  it('plans nothing on a day with no time', () => {
    const plan = planToday([task({ title: 'A', size: 'small' })], '2026-12-09', budget);
    expect(plan.today).toEqual([]);
    expect(plan.minutes).toEqual({ used: 0, budget: 0 });
  });

  it('plans nothing while away', () => {
    const plan = planToday([task({ title: 'A', size: 'small' })], TODAY, budget, [{ from: '2026-12-07', to: '2026-12-10', note: 'Goa' }]);
    expect(plan.today).toEqual([]);
    expect(plan.away).toEqual({ from: '2026-12-07', to: '2026-12-10', note: 'Goa' });
  });
});
