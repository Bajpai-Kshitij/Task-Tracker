// Changes one setting in rules.yaml in place, keeping comments and layout.
// Used by the Settings screen; everything else is edited by hand.
import yaml from 'js-yaml';
import { parseRules } from './rules.js';

const SECTION = (name) => new RegExp(`^${name}:\\s*(#.*)?$`);

const RESERVED = /^(true|false|null|yes|no|on|off|y|n|~)$/i;

function format(value) {
  if (Array.isArray(value)) return `[${value.map(format).join(', ')}]`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).map(([k, v]) => `${k}: ${format(v)}`).join(', ')} }`;
  if (typeof value === 'string') return /^[A-Za-z][A-Za-z0-9_.-]*$/.test(value) && !RESERVED.test(value) ? value : JSON.stringify(value);
  return String(value);
}

const formatKey = (k) => (/^[A-Za-z0-9_][A-Za-z0-9_. ()-]*$/.test(k) && !k.endsWith(' ') ? k : JSON.stringify(k));
const flow = (obj) => `{ ${Object.entries(obj).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}: ${format(v)}`).join(', ')} }`;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

/**
 * Sets one list's settings under feeds:, merging with what is there and
 * writing it as one line, e.g.  study.csv: { per_day: 1, revise_after_days: [1, 3] }
 */
export function setFeedRule(text, file, settings) {
  const lines = text === '' ? [] : text.split('\n');
  const at = lines.findIndex((l) => /^feeds:\s*(#.*)?$/.test(l));
  let out;
  if (at < 0) {
    const body = text.replace(/\n*$/, '');
    out = `${body ? `${body}\n\n` : ''}feeds:\n  ${formatKey(file)}: ${flow(settings)}\n`;
  } else {
    let end = at + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end]) || lines[end].trim().startsWith('#'))) end++;
    while (end > at + 1 && lines[end - 1].trim() === '') end--; // leave blank lines before the next section
    const child = lines.slice(at + 1, end).find((l) => l.trim() && !l.trim().startsWith('#'));
    const indent = child ? /^\s*/.exec(child)[0] : '  ';
    const keyRe = new RegExp(`^${indent}(["']?)${escape(file)}\\1:(.*)$`);
    const i = lines.findIndex((l, n) => n > at && n < end && keyRe.test(l));
    if (i < 0) {
      lines.splice(end, 0, `${indent}${formatKey(file)}: ${flow(settings)}`);
    } else {
      const rest = keyRe.exec(lines[i])[2];
      const comment = /(\s+#.*)$/.exec(rest)?.[1] ?? '';
      const inline = rest.slice(0, rest.length - comment.length).trim();
      let blockEnd = i + 1;
      while (blockEnd < end && (lines[blockEnd].trim() === '' || /^\s*/.exec(lines[blockEnd])[0].length > indent.length)) blockEnd++;
      while (blockEnd > i + 1 && lines[blockEnd - 1].trim() === '') blockEnd--;
      const current = (inline ? yaml.load(inline) : yaml.load(lines.slice(i + 1, blockEnd).map((l) => l.slice(indent.length + 2)).join('\n'))) || {};
      lines.splice(i, blockEnd - i, `${indent}${formatKey(file)}: ${flow({ ...current, ...settings })}${comment}`);
    }
    out = lines.join('\n');
  }
  const own = parseRules(out).errors.filter((e) => e.message.startsWith(`feeds.${file}`));
  if (own.length) throw new Error(own[0].message);
  return out;
}

/** Removes one list's entry (one line, or a block) from feeds:. Unchanged if absent. */
export function removeFeedRule(text, file) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^feeds:\s*(#.*)?$/.test(l));
  if (at < 0) return text;
  let end = at + 1;
  while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end]) || lines[end].trim().startsWith('#'))) end++;
  const child = lines.slice(at + 1, end).find((l) => l.trim() && !l.trim().startsWith('#'));
  if (!child) return text;
  const indent = /^\s*/.exec(child)[0];
  const keyRe = new RegExp(`^${indent}(["']?)${escape(file)}\\1:(.*)$`);
  const i = lines.findIndex((l, n) => n > at && n < end && keyRe.test(l));
  if (i < 0) return text;
  let blockEnd = i + 1;
  while (blockEnd < end && (lines[blockEnd].trim() === '' || /^\s*/.exec(lines[blockEnd])[0].length > indent.length)) blockEnd++;
  while (blockEnd > i + 1 && lines[blockEnd - 1].trim() === '') blockEnd--;
  lines.splice(i, blockEnd - i);
  return lines.join('\n');
}
