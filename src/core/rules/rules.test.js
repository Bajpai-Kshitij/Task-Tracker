import { describe, it, expect } from 'vitest';
import { createMemoryStore } from '../store/memoryStore.js';
import { parseRules, loadRules, feedRule, DEFAULT_RULES, DEFAULT_RULES_YAML, RULES_FILE } from './rules.js';
import { describeRules } from './describe.js';

const errorsOf = (text) => parseRules(text).errors;

describe('parseRules: defaults and merging', () => {
  it('the default file parses to the default rules with no errors', () => {
    expect(parseRules(DEFAULT_RULES_YAML)).toEqual({ rules: DEFAULT_RULES, errors: [] });
  });

  it('an empty or comment-only file means all defaults', () => {
    expect(parseRules('')).toEqual({ rules: DEFAULT_RULES, errors: [] });
    expect(parseRules('# nothing yet\n')).toEqual({ rules: DEFAULT_RULES, errors: [] });
  });

  it('fills anything you leave out from the defaults', () => {
    const { rules, errors } = parseRules('day:\n  limit: { big: 2 }\n');
    expect(errors).toEqual([]);
    expect(rules.day.limit).toEqual({ big: 2, medium: 3, small: 5 });
    expect(rules.day.starts_at).toBe(DEFAULT_RULES.day.starts_at);
    expect(rules.habits).toEqual(DEFAULT_RULES.habits);
  });

  it('accepts an unquoted time', () => {
    expect(parseRules('day:\n  starts_at: 04:30\n').rules.day.starts_at).toBe('04:30');
  });

  it('replaces lists instead of merging them', () => {
    const { rules } = parseRules('habits:\n  missed_reasons: [Scrolling]\n');
    expect(rules.habits.missed_reasons).toEqual(['Scrolling']);
  });
});

describe('feedRule', () => {
  const { rules } = parseRules([
    'feeds:',
    '  default: { per_day: 1, revise_after_days: [2, 5] }',
    '  java.md: { days: [Sat, Sun] }',
    '  revision.csv: { per_day: 2, revise_after_days: [], when_finished: restart }',
  ].join('\n'));

  it('combines the default with the file’s own settings', () => {
    expect(feedRule(rules, 'java.md')).toEqual({
      per_day: 1, days: ['Sat', 'Sun'], revise_after_days: [2, 5], when_finished: 'stop', important: true, mix_every_days: 2, pattern_after_days: 7,
    });
    expect(feedRule(rules, 'revision.csv')).toMatchObject({ per_day: 2, revise_after_days: [], when_finished: 'restart' });
  });

  it('uses the default for a file dropped in without a rule', () => {
    expect(feedRule(rules, 'new.csv')).toEqual({
      per_day: 1, days: 'all', revise_after_days: [2, 5], when_finished: 'stop', important: true, mix_every_days: 2, pattern_after_days: 7,
    });
  });
});

describe('parseRules: mistakes are reported with line numbers', () => {
  it('names an unknown key and suggests the close one', () => {
    expect(errorsOf('day:\n  start_at: "04:00"\n')).toEqual([
      { line: 2, message: 'Unknown setting "day.start_at". Did you mean "starts_at"?' },
    ]);
  });

  it('reports YAML syntax errors with their line', () => {
    const [err] = errorsOf('day:\n  limit: { big: 1\nweek:\n');
    expect(err.line).toBeGreaterThanOrEqual(2);
    expect(err.message).toMatch(/YAML/);
  });

  it('checks weekday names inside a feed', () => {
    expect(errorsOf('feeds:\n  java.md:\n    days: [Sat, Sunday]\n')).toEqual([
      { line: 3, message: 'feeds.java.md.days: "Sunday" is not a weekday (use Mon, Tue, Wed, Thu, Fri, Sat, Sun)' },
    ]);
  });

  it('checks times, sizes, counts and booleans', () => {
    const text = [
      'day:',
      '  starts_at: "4am"',
      '  limit: { big: -1 }',
      'size:',
      '  default: huge',
      'importance:',
      '  default: maybe',
    ].join('\n');
    expect(errorsOf(text).map((e) => [e.line, e.message])).toEqual([
      [2, 'day.starts_at: "4am" is not a time (use HH:MM, e.g. "04:00")'],
      [3, 'day.limit.big: must be a whole number 0 or more'],
      [5, 'size.default: must be one of small, medium, big'],
      [7, 'importance.default: must be true or false'],
    ]);
  });

  it('requires revision days to be increasing positive numbers', () => {
    expect(errorsOf('feeds:\n  default:\n    revise_after_days: [3, 1]\n')[0]).toEqual({
      line: 3, message: 'feeds.default.revise_after_days: must be increasing whole numbers above 0, e.g. [1, 3, 7, 21]',
    });
  });

  it('only allows .csv and .md file names under feeds', () => {
    expect(errorsOf('feeds:\n  study.txt: { per_day: 1 }\n')[0].message)
      .toBe('feeds.study.txt: feed names must be a .csv or .md file in feeds/');
  });

  it('does not allow a reason to be both excused and missed', () => {
    expect(errorsOf('habits:\n  excused_reasons: [Tired]\n  missed_reasons: [Tired, Games]\n')).toEqual([
      { line: 3, message: 'habits.missed_reasons: "Tired" is also an excused reason' },
    ]);
  });
});

describe('loadRules', () => {
  it('creates rules.yaml with the defaults when it is missing', async () => {
    const store = createMemoryStore();
    const result = await loadRules(store);
    expect(result).toEqual({ rules: DEFAULT_RULES, errors: [], source: 'default' });
    expect(await store.readText(RULES_FILE)).toBe(DEFAULT_RULES_YAML);
  });

  it('reads the file when it is valid', async () => {
    const store = createMemoryStore();
    await store.writeText(RULES_FILE, 'day:\n  urgent_within_days: 5\n');
    const result = await loadRules(store);
    expect(result.source).toBe('file');
    expect(result.rules.day.urgent_within_days).toBe(5);
  });

  it('keeps the last good rules when the file has mistakes, and leaves the file alone', async () => {
    const store = createMemoryStore();
    const lastGood = parseRules('day:\n  urgent_within_days: 5\n').rules;
    await store.writeText(RULES_FILE, 'day:\n  urgent_within_days: soon\n');
    const result = await loadRules(store, lastGood);
    expect(result.source).toBe('last-good');
    expect(result.rules).toEqual(lastGood);
    expect(result.errors[0].line).toBe(2);
    expect(await store.readText(RULES_FILE)).toBe('day:\n  urgent_within_days: soon\n');
  });

  it('falls back to defaults when there is no last good version', async () => {
    const store = createMemoryStore();
    await store.writeText(RULES_FILE, 'day: [\n');
    expect((await loadRules(store)).source).toBe('default');
  });
});

describe('describeRules', () => {
  const { rules } = parseRules([
    'feeds:',
    '  study.csv: { per_day: 1 }',
    '  java.md: { days: [Sat, Sun], revise_after_days: [] }',
    '  revision.csv: { per_day: 2, revise_after_days: [], when_finished: restart }',
    '  old.csv: { per_day: 0 }',
  ].join('\n'));
  const text = describeRules(rules).flatMap((s) => s.lines);

  it('explains each feed in plain words', () => {
    expect(text).toContain('study.csv: 1 item at a time, every day. No revision.');
    expect(text).toContain('java.md: 1 item at a time, on Sat and Sun. No revision.');
    expect(text).toContain('revision.csv: 2 items at a time, every day. No revision. When the file is finished, it starts again from the top.');
    expect(text).toContain('old.csv: paused.');
    expect(text).toContain('Any other file in feeds/: 1 item at a time, every day. No revision.');
  });

  it('explains the day, the matrix and habits', () => {
    expect(text).toContain('A day starts at 04:00; anything earlier counts as the day before.');
    expect(text).toContain('Today fills until its minutes are used: Mon 120, Tue 120, Wed 120, Thu 120, Fri 120, Sat 240, Sun 240. Small 15, medium 45, big 90 minutes.');
    expect(text).toContain('A task is urgent when it is overdue or due within 2 days.');
    expect(text).toContain('New tasks start as important; tap to lower.');
    expect(text).toContain('Excused, shown as N/A and not counted: Travelling, Office overwork, Unwell or tired, Home came up.');
  });
});

describe('notifications and focus settings', () => {
  it('have defaults and are checked', () => {
    const { rules } = parseRules('');
    expect(rules.notifications).toEqual({ habits: true, reminders_at: '09:00', focus_end: true });
    expect(rules.focus).toEqual({ default_minutes: 25, choices: [15, 25, 45, 60] });
    expect(errorsOf('focus:\n  default_minutes: 0\n  choices: [10, 0]\n').map((e) => e.message)).toEqual([
      'focus.default_minutes: must be a whole number 1 or more',
      'focus.choices: must be a list of minutes above 0, e.g. [15, 25, 45]',
    ]);
    expect(parseRules('notifications:\n  reminders_at: ""\n').rules.notifications.reminders_at).toBe('');
  });
});

describe('setRuleValue (Settings edits rules.yaml in place)', () => {
  it('changes one value and keeps the comment', async () => {
    const { setRuleValue } = await import('./edit.js');
    const text = 'habits:\n  ask_reasons_at: "22:00"     # one prompt\n  excused_reasons: [A]\n';
    expect(setRuleValue(text, ['habits', 'ask_reasons_at'], '21:30')).toBe('habits:\n  ask_reasons_at: "21:30"     # one prompt\n  excused_reasons: [A]\n');
  });

  it('adds a missing key under its section, or a missing section at the end', async () => {
    const { setRuleValue } = await import('./edit.js');
    expect(setRuleValue('focus:\n  choices: [10]\n', ['focus', 'default_minutes'], 30)).toBe('focus:\n  default_minutes: 30\n  choices: [10]\n');
    expect(setRuleValue('day:\n  starts_at: "04:00"\n', ['focus', 'choices'], [10, 20])).toBe('day:\n  starts_at: "04:00"\n\nfocus:\n  choices: [10, 20]\n');
    expect(setRuleValue('', ['notifications', 'habits'], false)).toBe('notifications:\n  habits: false\n');
  });

  it('refuses a value the rules would reject, and keys inside { } on one line', async () => {
    const { setRuleValue } = await import('./edit.js');
    expect(() => setRuleValue('', ['focus', 'default_minutes'], 0)).toThrow(/1 or more/);
    expect(() => setRuleValue('day:\n  limit: { big: 1 }\n', ['day', 'limit', 'big'], 2)).toThrow(/by hand/);
  });
});

describe('revision is opt-in per list', () => {
  it('defaults to no revision', () => {
    expect(parseRules('').rules.feeds.default.revise_after_days).toEqual([]);
  });
});

describe('setFeedRule (list settings from the app)', () => {
  it('writes or replaces one list\'s line under feeds:', async () => {
    const { setFeedRule } = await import('./edit.js');
    const text = 'feeds:\n  default:\n    per_day: 1\n  study.csv: { per_day: 1 }   # mine\n  java.md:\n    days: [Sat]\n\nweek:\n  starts_on: Mon\n';
    const a = setFeedRule(text, 'study.csv', { revise_after_days: [1, 3, 7, 21] });
    expect(a).toBe('feeds:\n  default:\n    per_day: 1\n  study.csv: { per_day: 1, revise_after_days: [1, 3, 7, 21] }   # mine\n  java.md:\n    days: [Sat]\n\nweek:\n  starts_on: Mon\n');
    const b = setFeedRule(a, 'java.md', { per_day: 0 });
    expect(b).toContain('  java.md: { days: [Sat], per_day: 0 }\n\nweek:');
    const c = setFeedRule(b, 'New list.csv', { revise_after_days: [] });
    expect(parseRules(c).rules.feeds['New list.csv']).toEqual({ revise_after_days: [] });
    expect(setFeedRule('', 'a.csv', { per_day: 2 })).toBe('feeds:\n  a.csv: { per_day: 2 }\n');
  });

  it('quotes file names that need it and checks the result', async () => {
    const { setFeedRule } = await import('./edit.js');
    const t = setFeedRule('', 'Coding: hard.csv', { per_day: 1 });
    expect(parseRules(t).rules.feeds['Coding: hard.csv']).toEqual({ per_day: 1 });
    expect(() => setFeedRule('', 'a.csv', { per_day: -1 })).toThrow(/0 or more/);
  });
});

describe('time budget settings', () => {
  it('have defaults and are checked', () => {
    const { rules } = parseRules('');
    expect(rules.day.plan).toBe('budget');
    expect(rules.time).toEqual({ minutes: { small: 15, medium: 45, big: 90 }, budget: { Mon: 120, Tue: 120, Wed: 120, Thu: 120, Fri: 120, Sat: 240, Sun: 240 } });
    expect(errorsOf('day:\n  plan: hours\ntime:\n  minutes: { small: 0 }\n  budget: { Funday: 10 }\nfeeds:\n  a.csv: { size: huge }\n').map((e) => e.message)).toEqual([
      'day.plan: must be one of budget, sizes',
      'time.minutes.small: must be a whole number 1 or more',
      'Unknown setting "time.budget.Funday".',
      'feeds.a.csv.size: must be one of small, medium, big',
    ]);
  });
});

describe('setRuleValue with a { } value', () => {
  it('writes an object as one line', async () => {
    const { setRuleValue } = await import('./edit.js');
    const t = setRuleValue('', ['time', 'budget'], { Mon: 60, Tue: 60, Wed: 60, Thu: 60, Fri: 60, Sat: 0, Sun: 0 });
    expect(t).toBe('time:\n  budget: { Mon: 60, Tue: 60, Wed: 60, Thu: 60, Fri: 60, Sat: 0, Sun: 0 }\n');
    expect(parseRules(t).rules.time.budget.Sat).toBe(0);
  });
});

describe('setFeedRule removing a key', () => {
  it('drops keys set to null', async () => {
    const { setFeedRule } = await import('./edit.js');
    expect(setFeedRule('feeds:\n  a.csv: { size: big, minutes: 120 }\n', 'a.csv', { minutes: null })).toBe('feeds:\n  a.csv: { size: big }\n');
  });
});
