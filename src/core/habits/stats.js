// Habit scores, streaks, weekly grid and reasons, all computed from the log.
// Score = done / (scheduled days − N/A days). A past scheduled day with no
// mark counts as missed; today only counts once it is marked.
import { addDays, weekday, weekStart } from '../localDate.js';
import { awayOn } from '../away.js';

const marksOf = (log, habitId) => new Map(log.filter((r) => r.habit === habitId).map((r) => [r.date, r]));

/** Whether the habit runs on `date` (its weekdays, and not before it was created). */
export function isScheduled(habit, date, away = []) {
  if (habit.created && date < habit.created) return false;
  if (awayOn(away, date)) return false;
  return !habit.days || habit.days.split(' ').includes(weekday(date));
}

function* datesBetween(from, to) {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

/** @returns {{scheduled: number, done: number, na: number, missed: number, pct: number|null}} */
export function score(habit, log, from, to, today, away = []) {
  const marks = marksOf(log, habit.id);
  const out = { scheduled: 0, done: 0, na: 0, missed: 0 };
  const end = to < today ? to : today;
  for (const date of datesBetween(from, end)) {
    if (!isScheduled(habit, date, away)) continue;
    const status = marks.get(date)?.status;
    if (date === today && !status) continue;
    out.scheduled++;
    if (status === 'done') out.done++;
    else if (status === 'na') out.na++;
    else out.missed++;
  }
  const counted = out.scheduled - out.na;
  return { ...out, pct: counted > 0 ? Math.round((out.done / counted) * 100) : null };
}

/** Days done in a row up to today; N/A and rest days do not break it. */
export function streak(habit, log, today, away = []) {
  const marks = marksOf(log, habit.id);
  let count = 0;
  const limit = addDays(today, -3660); // hand-written habits may lack "created"
  const first = habit.created && habit.created > limit ? habit.created : limit;
  for (let date = today; date >= first; date = addDays(date, -1)) {
    if (!isScheduled(habit, date, away)) continue;
    const status = marks.get(date)?.status;
    if (status === 'done') count++;
    else if (status === 'na' || (date === today && !status)) continue;
    else break;
  }
  return count;
}

/** The current week as a Mon–Sun grid with a score per habit. */
export function weekGrid(habits, log, today, rules, away = []) {
  const start = weekStart(today, rules.week.starts_on);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const rows = habits.map((habit) => {
    const marks = marksOf(log, habit.id);
    return {
      habit,
      cells: dates.map((date) => ({
        date,
        scheduled: isScheduled(habit, date, away),
        away: Boolean(awayOn(away, date)),
        future: date > today,
        status: marks.get(date)?.status ?? '',
        reason: marks.get(date)?.reason ?? '',
      })),
      score: score(habit, log, dates[0], dates[6], today, away),
      streak: streak(habit, log, today, away),
    };
  });
  return { weekStart: start, dates, rows };
}

/** Score per week for the last `weeks` weeks, oldest first. */
export function weeklyHistory(habit, log, today, rules, weeks = 12, away = []) {
  const current = weekStart(today, rules.week.starts_on);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(current, -7 * (weeks - 1 - i));
    return { weekStart: start, ...score(habit, log, start, addDays(start, 6), today, away) };
  });
}

/** How often each reason was given between two dates, most common first. */
export function reasonsBreakdown(log, from, to) {
  const counts = new Map();
  for (const r of log) {
    if (!r.reason || r.date < from || r.date > to) continue;
    const key = `${r.status}\u0000${r.reason}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([key, count]) => {
    const [status, reason] = key.split('\u0000');
    return { reason, status, count };
  }).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/** Habits due on `date` that have no mark yet (for the evening prompt). */
export function unmarked(habits, log, date, away = []) {
  const marked = new Set(log.filter((r) => r.date === date).map((r) => r.habit));
  return habits.filter((h) => isScheduled(h, date, away) && !marked.has(h.id));
}
