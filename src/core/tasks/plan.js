// Eisenhower matrix + 1-3-5 rule: which open tasks go on Today.
import { daysBetween } from '../localDate.js';
import { parseBool, SIZES } from './taskFiles.js';

const OPEN = new Set(['', 'todo', 'doing']);
const RANK = { big: 0, medium: 1, small: 2 };

/**
 * @returns {{important: boolean, urgent: boolean, overdue: boolean, quadrant: 1|2|3|4}}
 *   1 do first · 2 schedule · 3 quick / batch · 4 drop
 */
export function classify(task, today, rules) {
  const important = parseBool(task.important, rules.importance.default) ?? rules.importance.default;
  const due = (task.due ?? '').trim();
  let until = null;
  try { if (due) until = daysBetween(today, due); } catch { until = null; }
  const overdue = until !== null && until < 0;
  const urgent = parseBool(task.urgent, false) === true || (until !== null && until <= rules.day.urgent_within_days);
  const quadrant = important ? (urgent ? 1 : 2) : (urgent ? 3 : 4);
  return { important, urgent, overdue, quadrant };
}

function compare(a, b) {
  return a.quadrant - b.quadrant
    || Number(b.overdue) - Number(a.overdue)
    || (a.due || '9999').localeCompare(b.due || '9999')
    || Number(b.status === 'doing') - Number(a.status === 'doing')
    || (a.created || '').localeCompare(b.created || '')
    || a.index - b.index;
}

/**
 * @param {object[]} rows tasks.csv rows
 * @returns {{today: object[], notToday: object[], later: object[], paused: object[]}}
 *   each item is the row plus size (normalised), quadrant, urgent, overdue, focus
 */
export function planToday(rows, today, rules) {
  const annotate = (row, index) => ({
    ...row,
    size: SIZES.includes(row.size) ? row.size : rules.size.default,
    ...classify(row, today, rules),
    index,
    focus: false,
  });
  const all = rows.map(annotate);

  // A split task shows only its first open part.
  const shownPart = new Map();
  for (const t of all) {
    if (t.parent && OPEN.has(t.status) && !shownPart.has(t.parent)) shownPart.set(t.parent, t.id);
  }

  const later = [];
  const paused = [];
  const candidates = [];
  for (const t of all) {
    if (t.status === 'paused') paused.push(t);
    else if (!OPEN.has(t.status)) continue; // e.g. 'split' parents
    else if (t.parent && shownPart.get(t.parent) !== t.id) continue;
    else if (t.show_from && t.show_from > today) later.push(t);
    else candidates.push(t);
  }
  candidates.sort(compare);

  const slots = { ...rules.day.limit };
  const planned = [];
  const notToday = [];
  for (const t of candidates) {
    if (t.quadrant !== 4 && slots[t.size] > 0) { slots[t.size]--; planned.push(t); } else notToday.push(t);
  }

  // Eat the frog: the biggest important task goes first.
  const important = planned.filter((t) => t.quadrant <= 2);
  const frog = important.length ? important.reduce((best, t) => (RANK[t.size] < RANK[best.size] ? t : best)) : null;
  if (frog) {
    frog.focus = true;
    planned.splice(planned.indexOf(frog), 1);
    planned.unshift(frog);
  }

  later.sort((a, b) => a.show_from.localeCompare(b.show_from) || a.index - b.index);
  return { today: planned, notToday, later, paused };
}
