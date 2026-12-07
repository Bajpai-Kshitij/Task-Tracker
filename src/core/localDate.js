// Local calendar dates as 'YYYY-MM-DD' strings. Never uses toISOString(),
// which gives the UTC date (wrong before 05:30 in India).

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n, w = 2) => String(n).padStart(w, '0');

/** Parses 'YYYY-MM-DD' to a UTC-midnight epoch, so day maths ignores DST. */
function parse(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (m) {
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (format(ms) === date) return ms;
  }
  throw new Error(`Not a valid date (YYYY-MM-DD): "${date}"`);
}

function format(ms) {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * The calendar date a moment belongs to, in the device's time zone.
 * Times before `startsAt` (HH:MM) count as the previous day.
 * @param {Date} [now]
 * @param {string} [startsAt]
 */
export function toLocalDate(now = new Date(), startsAt = '00:00') {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startsAt);
  if (!m) throw new Error(`day.starts_at must be HH:MM, got "${startsAt}"`);
  const shifted = new Date(now.getTime() - (+m[1] * 60 + +m[2]) * 60 * 1000);
  return `${pad(shifted.getFullYear(), 4)}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`;
}

export function addDays(date, days) {
  return format(parse(date) + days * DAY_MS);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from, to) {
  return Math.round((parse(to) - parse(from)) / DAY_MS);
}

/** 'Mon' … 'Sun'. */
export function weekday(date) {
  return WEEKDAYS[new Date(parse(date)).getUTCDay()];
}

/** The first day of the week containing `date`, for a week starting on `startsOn`. */
export function weekStart(date, startsOn = 'Mon') {
  const start = WEEKDAYS.indexOf(startsOn);
  if (start < 0) throw new Error(`week.starts_on must be one of ${WEEKDAYS.join(', ')}`);
  const back = (new Date(parse(date)).getUTCDay() - start + 7) % 7;
  return addDays(date, -back);
}
