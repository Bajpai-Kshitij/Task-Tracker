// Changes one setting in rules.yaml in place, keeping comments and layout.
// Used by the Settings screen; everything else is edited by hand.
import { parseRules } from './rules.js';

const SECTION = (name) => new RegExp(`^${name}:\\s*(#.*)?$`);

function format(value) {
  if (Array.isArray(value)) return `[${value.map(format).join(', ')}]`;
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

/**
 * @param {string} text current rules.yaml
 * @param {[string, string]} path section and key, e.g. ['focus', 'default_minutes']
 * @returns {string} the new text (checked by parseRules)
 */
export function setRuleValue(text, path, value) {
  if (path.length !== 2) throw new Error(`Change ${path.join('.')} in rules.yaml by hand`);
  const [section, key] = path;
  const lines = text.split('\n');
  const at = lines.findIndex((l) => SECTION(section).test(l));
  const entry = `  ${key}: ${format(value)}`;
  let out;

  if (at < 0) {
    if (lines.some((l) => l.startsWith(`${section}:`))) throw new Error(`Change ${path.join('.')} in rules.yaml by hand`);
    const body = text.replace(/\n*$/, '');
    out = `${body ? `${body}\n\n` : ''}${section}:\n${entry}\n`;
  } else {
    let end = at + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end]) || lines[end].trim().startsWith('#'))) end++;
    const keyRe = new RegExp(`^(\\s+)${key}:(.*)$`);
    const found = lines.slice(at + 1, end).findIndex((l) => keyRe.test(l));
    if (found >= 0) {
      const i = at + 1 + found;
      const [, indent, rest] = keyRe.exec(lines[i]);
      const comment = /(\s+#.*)$/.exec(rest)?.[1] ?? '';
      lines[i] = `${indent}${key}: ${format(value)}${comment}`;
    } else {
      lines.splice(at + 1, 0, entry);
    }
    out = lines.join('\n');
  }

  const own = parseRules(out).errors.filter((e) => e.message.startsWith(`${path.join('.')}:`));
  if (own.length) throw new Error(own[0].message);
  return out;
}
