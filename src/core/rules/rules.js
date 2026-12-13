// rules.yaml: every automatic rule for one profile, in one readable file.
// parseRules checks it against SCHEMA and fills gaps from DEFAULT_RULES;
// mistakes come back with line numbers instead of being guessed around.
import yaml from 'js-yaml';

export const RULES_FILE = 'rules.yaml';
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SIZES = ['small', 'medium', 'big'];

export const DEFAULT_RULES = Object.freeze({
  day: { starts_at: '04:00', plan: 'budget', limit: { big: 1, medium: 3, small: 5 }, urgent_within_days: 2 },
  time: {
    minutes: { small: 15, medium: 45, big: 90 },
    budget: { Mon: 120, Tue: 120, Wed: 120, Thu: 120, Fri: 120, Sat: 240, Sun: 240 },
  },
  importance: { default: true },
  size: { default: 'medium' },
  feeds: {
    default: { per_day: 1, days: 'all', revise_after_days: [], when_finished: 'stop', important: true },
  },
  automatic: { carry_over_unfinished: true, ask_after_postponed: 3, pause_not_important_after_days: 14 },
  habits: {
    ask_reasons_at: '22:00',
    excused_reasons: ['Travelling', 'Office overwork', 'Unwell or tired', 'Home came up'],
    missed_reasons: ['Entertainment', 'Games', 'Scrolling', 'Went out', 'Forgot'],
  },
  week: { starts_on: 'Mon', review_on: 'Mon' },
  notifications: { habits: true, reminders_at: '09:00', focus_end: true },
  focus: { default_minutes: 25, choices: [15, 25, 45, 60] },
});

export const DEFAULT_RULES_YAML = `# rules.yaml: all automatic logic for this profile.
# The app re-reads this file every time it opens. If something here is wrong,
# the app shows the line number and keeps using the last version that worked.
# Anything you delete falls back to the value shown here.

day:
  starts_at: "04:00"          # work done before this counts for the day before
  plan: budget                # budget: fill Today by minutes (time: below); sizes: the 1-3-5 rule
  limit: { big: 1, medium: 3, small: 5 }   # 1-3-5 rule, used when plan: sizes
  urgent_within_days: 2       # due this soon, or overdue = urgent

time:
  minutes: { small: 15, medium: 45, big: 90 }   # a task's minutes unless it has its own
  budget: { Mon: 120, Tue: 120, Wed: 120, Thu: 120, Fri: 120, Sat: 240, Sun: 240 }   # minutes for Today

importance:
  default: true               # new tasks start important; tap to lower

size:
  default: medium             # small / medium / big

feeds:
  # Every .csv or .md file in feeds/ is a feed. "default" applies to all of them;
  # add a block named after a file to change just that file.
  default:
    per_day: 1                # items open at a time; finishing one pulls the next (0 = paused)
    days: all                 # or a list, e.g. [Sat, Sun]
    revise_after_days: []     # e.g. [1, 3, 7, 21]: a done item comes back to revise
    when_finished: stop       # or restart: begin the file again from the top
    important: true
  # study.csv: { revise_after_days: [1, 3, 7, 21] }
  # revision.csv: { per_day: 2, when_finished: restart }
  # java.md: { days: [Sat, Sun] }

automatic:
  carry_over_unfinished: true          # repeating task left undone stays open; false = record it as missed when the next is due
  ask_after_postponed: 3               # then: split it, schedule it or drop it
  pause_not_important_after_days: 14   # not important + not urgent; 0 = never

habits:
  ask_reasons_at: "22:00"     # one prompt for habits not marked yet
  excused_reasons:            # shown as N/A, not counted against you
    [Travelling, Office overwork, Unwell or tired, Home came up]
  missed_reasons:             # counted as a miss
    [Entertainment, Games, Scrolling, Went out, Forgot]

week:
  starts_on: Mon
  review_on: Mon

notifications:
  habits: true                # evening prompt at habits.ask_reasons_at
  reminders_at: "09:00"       # when reminders.csv items alert; "" = off
  focus_end: true             # alert when a focus session ends

focus:
  default_minutes: 25
  choices: [15, 25, 45, 60]   # offered when you start a focus session
`;

// ------------------------------------------------------------------ schema

const leaf = (check) => ({ leaf: check });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const weekdayHint = `(use ${WEEKDAYS.join(', ')})`;

const time = leaf((v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(typeof v === 'string' ? v : '');
  if (!m || +m[1] > 23 || +m[2] > 59) return { error: `"${v}" is not a time (use HH:MM, e.g. "04:00")` };
  return { value: `${m[1].padStart(2, '0')}:${m[2]}` };
});
const count = leaf((v) => (Number.isInteger(v) && v >= 0 ? { value: v } : { error: 'must be a whole number 0 or more' }));
const positive = leaf((v) => (Number.isInteger(v) && v >= 1 ? { value: v } : { error: 'must be a whole number 1 or more' }));
const bool = leaf((v) => (typeof v === 'boolean' ? { value: v } : { error: 'must be true or false' }));
const oneOf = (values) => leaf((v) => (values.includes(v) ? { value: v } : { error: `must be one of ${values.join(', ')}` }));
const weekday = leaf((v) => (WEEKDAYS.includes(v) ? { value: v } : { error: `"${v}" is not a weekday ${weekdayHint}` }));
const days = leaf((v) => {
  if (v === 'all') return { value: v };
  if (!Array.isArray(v) || v.length === 0) return { error: 'must be all or a list like [Mon, Wed]' };
  const bad = v.find((d) => !WEEKDAYS.includes(d));
  return bad !== undefined ? { error: `"${bad}" is not a weekday ${weekdayHint}` } : { value: [...v] };
});
const revise = leaf((v) => {
  const ok = Array.isArray(v) && v.every((n, i) => Number.isInteger(n) && n > 0 && (i === 0 || n > v[i - 1]));
  return ok ? { value: [...v] } : { error: 'must be increasing whole numbers above 0, e.g. [1, 3, 7, 21]' };
});
const reasons = leaf((v) => {
  const ok = Array.isArray(v) && v.every((r) => typeof r === 'string' && r.trim() !== '');
  return ok ? { value: v.map((r) => r.trim()) } : { error: 'must be a list of words, e.g. [Travelling, Scrolling]' };
});

const timeOrOff = leaf((v) => (v === '' ? { value: '' } : time.leaf(v)));
const minutesList = leaf((v) => (Array.isArray(v) && v.length > 0 && v.every((n) => Number.isInteger(n) && n > 0)
  ? { value: [...v] } : { error: 'must be a list of minutes above 0, e.g. [15, 25, 45]' }));

export const REVISION_METHODS = ['off', 'spaced', 'mix', 'pattern'];
const FEED = {
  per_day: count, days, revise_after_days: revise, when_finished: oneOf(['stop', 'restart']), important: bool,
  revision: oneOf(REVISION_METHODS), mix_every_days: positive, pattern_after_days: positive,
  size: oneOf(SIZES), minutes: positive,
};
const FEEDS = { feeds: true };

const SCHEMA = {
  day: { starts_at: time, plan: oneOf(['budget', 'sizes']), limit: { big: count, medium: count, small: count }, urgent_within_days: count },
  time: {
    minutes: { small: positive, medium: positive, big: positive },
    budget: { Mon: count, Tue: count, Wed: count, Thu: count, Fri: count, Sat: count, Sun: count },
  },
  importance: { default: bool },
  size: { default: oneOf(SIZES) },
  feeds: FEEDS,
  automatic: { carry_over_unfinished: bool, ask_after_postponed: positive, pause_not_important_after_days: count },
  habits: { ask_reasons_at: time, excused_reasons: reasons, missed_reasons: reasons },
  week: { starts_on: weekday, review_on: weekday },
  notifications: { habits: bool, reminders_at: timeOrOff, focus_end: bool },
  focus: { default_minutes: positive, choices: minutesList },
};

// ------------------------------------------------------------------ helpers

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/** The line (1-based) of the deepest key along `path` found in the text. */
export function lineOf(lines, path) {
  const stack = [];
  let best = { depth: 0, line: 1 };
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)(["']?)([^"'#:\s][^"'#:]*?)\2\s*:(\s|$)/.exec(lines[i]);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    stack.push({ indent, key: m[3].trim() });
    const keys = stack.map((s) => s.key);
    if (keys.length <= path.length && keys.every((k, j) => k === path[j]) && keys.length > best.depth) {
      best = { depth: keys.length, line: i + 1 };
      if (keys.length === path.length) break;
    }
  }
  return best.line;
}

function validate(value, spec, path, report) {
  if (spec.leaf) {
    const res = spec.leaf(value);
    if (res.error) report(path, res.error);
    return res.value;
  }
  if (!isObj(value)) { report(path, 'must be a group of settings'); return undefined; }
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    const childPath = [...path, key];
    if (spec === FEEDS) {
      if (key !== 'default' && !/^[^/\\]+\.(csv|md)$/.test(key)) {
        report(childPath, 'feed names must be a .csv or .md file in feeds/');
        continue;
      }
      const v = validate(child ?? {}, FEED, childPath, report);
      if (v !== undefined) out[key] = v;
      continue;
    }
    if (!(key in spec)) {
      const near = Object.keys(spec).find((k) => editDistance(k, key) <= 2);
      report(childPath, `Unknown setting "${childPath.join('.')}".${near ? ` Did you mean "${near}"?` : ''}`, true);
      continue;
    }
    const v = validate(child, spec[key], childPath, report);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? structuredClone(base) : over;
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out;
}

// ------------------------------------------------------------------ API

/**
 * @param {string} text contents of rules.yaml
 * @returns {{rules: object|null, errors: {line: number, message: string}[]}}
 */
export function parseRules(text) {
  let doc;
  try {
    doc = yaml.load(text);
  } catch (e) {
    return { rules: null, errors: [{ line: (e.mark?.line ?? 0) + 1, message: `YAML syntax error: ${e.reason || e.message}` }] };
  }
  if (doc === undefined || doc === null) return { rules: structuredClone(DEFAULT_RULES), errors: [] };
  if (!isObj(doc)) return { rules: null, errors: [{ line: 1, message: 'rules.yaml must be a list of settings like "day:"' }] };

  const lines = text.split(/\r?\n/);
  const errors = [];
  const report = (path, message, whole = false) => {
    errors.push({ line: lineOf(lines, path), message: whole ? message : `${path.join('.')}: ${message}` });
  };

  const given = validate(doc, SCHEMA, [], report);
  const excused = given.habits?.excused_reasons ?? DEFAULT_RULES.habits.excused_reasons;
  for (const r of given.habits?.missed_reasons ?? []) {
    if (excused.includes(r)) report(['habits', 'missed_reasons'], `"${r}" is also an excused reason`);
  }
  if (errors.length) return { rules: null, errors: errors.sort((a, b) => a.line - b.line) };

  const rules = merge(DEFAULT_RULES, given);
  // Named feeds keep only what the file says; feedRule() fills in the rest.
  rules.feeds = { ...given.feeds, default: merge(DEFAULT_RULES.feeds.default, given.feeds?.default) };
  return { rules, errors: [] };
}

/** Settings for one feed file: the feed default plus the file's own block. */
export function feedRule(rules, fileName) {
  return { mix_every_days: 2, pattern_after_days: 7, ...rules.feeds.default, ...(rules.feeds[fileName] || {}) };
}

/**
 * How a list is revised: 'off' | 'spaced' (Revise: X after set days) |
 * 'mix' (every N days a random finished item) | 'pattern' (once a pattern is finished).
 * A list that only sets revise_after_days is 'spaced'.
 */
export function revisionMethod(rules, fileName) {
  const rule = feedRule(rules, fileName);
  const method = rule.revision ?? 'spaced';
  if (method === 'spaced') return rule.revise_after_days.length ? 'spaced' : 'off';
  return method;
}

/**
 * Reads rules.yaml, creating it with the defaults if missing.
 * On mistakes, returns `lastGood` (or the defaults) and leaves the file alone.
 * @param {import('../store/port.js').Store} store
 * @param {object|null} [lastGood]
 */
export async function loadRules(store, lastGood = null) {
  const text = await store.readText(RULES_FILE);
  if (text === null) {
    await store.writeText(RULES_FILE, DEFAULT_RULES_YAML);
    return { rules: structuredClone(DEFAULT_RULES), errors: [], source: 'default' };
  }
  const { rules, errors } = parseRules(text);
  if (!errors.length) return { rules, errors, source: 'file' };
  return lastGood
    ? { rules: lastGood, errors, source: 'last-good' }
    : { rules: structuredClone(DEFAULT_RULES), errors, source: 'default' };
}
