// Practice revision for lists (feeds) whose revision is 'mix' or 'pattern'.
//   mix:     every N days, one random finished item → "Re-solve: X"
//   pattern: when every item of a pattern is finished, one of them comes back
//            N days after the last → "Re-solve (Pattern): X", linked to [[Pattern]]
import { addDays, daysBetween } from '../localDate.js';
import { feedRule, revisionMethod } from '../rules/rules.js';
import { makeTask } from '../tasks/taskFiles.js';
import { listFeedFiles, readFeed } from './feeds.js';

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const finished = (i) => Boolean(i.done) && i.done !== 'skipped';

export async function addPracticeTasks(store, rules, ctx, doneRows) {
  const { today, table, random } = ctx;
  const added = [];
  const allRefs = [...table.rows, ...doneRows];
  const add = (fields, rule) => {
    const task = makeTask({ source: 'practice', size: rule.size ?? rules.size.default, minutes: rule.minutes ? String(rule.minutes) : '', ...fields }, ctx);
    table.rows.push(task);
    added.push(task);
  };

  for (const name of await listFeedFiles(store)) {
    const method = revisionMethod(rules, name);
    if (method !== 'mix' && method !== 'pattern') continue;
    const rule = feedRule(rules, name);
    const { items } = await readFeed(store, name);

    if (method === 'mix') {
      const prefix = `${name}#~mix`;
      if (table.rows.some((t) => t.ref.startsWith(prefix))) continue;
      const last = allRefs.filter((r) => (r.ref ?? '').startsWith(prefix)).map((r) => r.created).filter(isDate).sort().pop();
      if (last && daysBetween(last, today) < rule.mix_every_days) continue;
      const pool = items.filter(finished);
      if (!pool.length) continue;
      const pick = pool[Math.floor(random() * pool.length)];
      add({ title: `Re-solve: ${pick.title}`, ref: `${prefix}@${today}`, important: rule.important }, rule);
      continue;
    }

    const byPattern = new Map();
    for (const i of items) if (i.pattern) byPattern.set(i.pattern, [...(byPattern.get(i.pattern) ?? []), i]);
    for (const [pattern, group] of byPattern) {
      const ref = `${name}#~pattern:${pattern}`;
      if (allRefs.some((r) => r.ref === ref)) continue;
      if (!group.every((i) => i.done)) continue;
      const pool = group.filter(finished);
      if (!pool.length) continue;
      const lastDone = pool.map((i) => i.done).filter(isDate).sort().pop() ?? today;
      const due = addDays(lastDone, rule.pattern_after_days);
      const pick = pool[Math.floor(random() * pool.length)];
      add({
        title: `Re-solve (${pattern}): ${pick.title}`, ref, important: rule.important,
        show_from: due > today ? due : '', notes: `[[${pattern}]]`,
      }, rule);
    }
  }
  return added;
}
