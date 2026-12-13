import { describe, it, expect } from 'vitest';
import { classify, planToday } from './plan.js';
import { rulesFrom } from '../testing/fixtures.js';

const TODAY = '2026-12-08';
const rules = rulesFrom('');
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
    const strict = rulesFrom('day:\n  urgent_within_days: 0\n');
    expect(classify(task({ due: TODAY }), TODAY, strict).urgent).toBe(true);
    expect(classify(task({ due: '2026-12-09' }), TODAY, strict).urgent).toBe(false);
  });

  it('uses the rules default when important is blank', () => {
    const notByDefault = rulesFrom('importance:\n  default: false\n');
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
