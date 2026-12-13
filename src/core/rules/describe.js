// Plain-word version of rules.yaml for the Rules screen.
import { feedRule, revisionMethod } from './rules.js';

const joinAnd = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

function feedSentence(rule, method = rule.revise_after_days.length ? 'spaced' : 'off') {
  const revise = {
    spaced: `When done, it comes back to revise after ${joinAnd(rule.revise_after_days.map(String))} days.`,
    mix: `Every ${rule.mix_every_days} days a random finished item comes back to re-solve.`,
    pattern: `When all items of a pattern are done, one comes back to re-solve after ${rule.pattern_after_days} days.`,
    off: 'No revision.',
  }[method];
  if (rule.per_day === 0) return method === 'off' ? 'paused.' : `not on Today. ${revise}`;
  const n = rule.per_day;
  const when = rule.days === 'all' ? 'every day' : `on ${joinAnd(rule.days)}`;
  const restart = rule.when_finished === 'restart' ? ' When the file is finished, it starts again from the top.' : '';
  return `${n} item${n === 1 ? '' : 's'} at a time, ${when}. ${revise}${restart}`;
}

/** @returns {{section: string, lines: string[]}[]} */
export function describeRules(rules) {
  const { day, importance, size, automatic: auto, habits, week } = rules;
  const named = Object.keys(rules.feeds).filter((k) => k !== 'default');
  return [
    {
      section: 'Day',
      lines: [
        `A day starts at ${day.starts_at}; anything earlier counts as the day before.`,
        day.plan === 'sizes'
          ? `Today holds at most ${day.limit.big} big, ${day.limit.medium} medium and ${day.limit.small} small tasks.`
          : `Today fills until its minutes are used: ${Object.entries(rules.time.budget).map(([d, m]) => `${d} ${m}`).join(', ')}. Small ${rules.time.minutes.small}, medium ${rules.time.minutes.medium}, big ${rules.time.minutes.big} minutes.`,
      ],
    },
    {
      section: 'Matrix',
      lines: [
        `A task is urgent when it is overdue or due within ${day.urgent_within_days} days.`,
        importance.default ? 'New tasks start as important; tap to lower.' : 'New tasks start as not important; tap to raise.',
        `New tasks are ${size.default} unless you pick another size.`,
      ],
    },
    {
      section: 'Feeds',
      lines: [
        ...named.map((name) => `${name}: ${feedSentence(feedRule(rules, name), revisionMethod(rules, name))}`),
        `Any other file in feeds/: ${feedSentence(rules.feeds.default)}`,
      ],
    },
    {
      section: 'Automatic',
      lines: [
        auto.carry_over_unfinished
          ? 'An unfinished repeating task stays open until you do it.'
          : 'An unfinished repeating task is recorded as missed when the next one is due.',
        `After ${auto.ask_after_postponed} postpones, you are asked to split, schedule or drop the task.`,
        auto.pause_not_important_after_days > 0
          ? `Tasks that are neither important nor urgent are paused after ${auto.pause_not_important_after_days} days.`
          : 'Tasks are never paused automatically.',
      ],
    },
    {
      section: 'Habits',
      lines: [
        `At ${habits.ask_reasons_at} you are asked about habits not marked yet today.`,
        `Excused, shown as N/A and not counted: ${habits.excused_reasons.join(', ')}.`,
        `Missed, counted against you: ${habits.missed_reasons.join(', ')}.`,
      ],
    },
    {
      section: 'Week',
      lines: [`Weeks start on ${week.starts_on}. Weekly review on ${week.review_on}.`],
    },
    {
      section: 'Notifications',
      lines: [
        rules.notifications.habits ? `Habit prompt at ${habits.ask_reasons_at}.` : 'No habit prompt.',
        rules.notifications.reminders_at ? `Reminders alert at ${rules.notifications.reminders_at} on their day.` : 'Reminders do not alert.',
        rules.notifications.focus_end ? 'An alert when a focus session ends.' : 'No alert when a focus session ends.',
      ],
    },
    {
      section: 'Focus',
      lines: [`Focus sessions last ${rules.focus.default_minutes} minutes unless you pick ${joinAnd(rules.focus.choices.map((m) => `${m}`))} minutes.`],
    },
  ];
}
