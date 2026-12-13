// A small Markdown reader for showing notes. It produces plain data, which
// the UI turns into React elements (never raw HTML), so a pasted note cannot
// run scripts. Only http(s) and mailto links are made clickable.

const FENCE = /^\s*```(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const TASK = /^(\s*)[-*+]\s+\[([ xX])\]\s*(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const ORDERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;

const indentOf = (spaces) => Math.floor(spaces.replace(/\t/g, '  ').length / 2);

/** @returns {object[]} blocks, each with the 0-based `line` it starts on */
export function parseBlocks(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const blocks = [];
  let i = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) i = end + 1;
  }
  let para = null;
  const flush = () => { if (para) { blocks.push(para); para = null; } };

  for (; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = FENCE.exec(line))) {
      flush();
      const start = i;
      const body = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) body.push(lines[i]);
      blocks.push({ type: 'code', lang: m[1].trim(), text: body.join('\n'), line: start });
    } else if (line.trim() === '') {
      flush();
    } else if ((m = HEADING.exec(line))) {
      flush(); blocks.push({ type: 'heading', level: m[1].length, text: m[2].trim(), line: i });
    } else if (HR.test(line)) {
      flush(); blocks.push({ type: 'hr', line: i });
    } else if ((m = TASK.exec(line))) {
      flush(); blocks.push({ type: 'task', checked: m[2] !== ' ', text: m[3], indent: indentOf(m[1]), line: i });
    } else if ((m = ORDERED.exec(line))) {
      flush(); blocks.push({ type: 'bullet', text: m[3], indent: indentOf(m[1]), ordered: true, number: m[2], line: i });
    } else if ((m = BULLET.exec(line))) {
      flush(); blocks.push({ type: 'bullet', text: m[2], indent: indentOf(m[1]), ordered: false, line: i });
    } else if ((m = QUOTE.exec(line))) {
      flush(); blocks.push({ type: 'quote', text: m[1], line: i });
    } else if (para) {
      para.text += `\n${line}`;
    } else {
      para = { type: 'para', text: line, line: i };
    }
  }
  flush();
  return blocks;
}

const INLINE = new RegExp([
  /`([^`]+)`/.source, // 1 code
  /\*\*([^*]+)\*\*/.source, // 2 bold
  /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.source, // 3 wiki target, 4 label
  /\[([^\]]+)\]\(([^)\s]+)\)/.source, // 5 link text, 6 href
  /\*([^*\s][^*]*)\*/.source, // 7 em
  /(?<!\w)_([^_\s][^_]*)_(?!\w)/.source, // 8 em
  /((?:https?:\/\/|mailto:)[^\s<>()]+)/.source, // 9 bare url
].join('|'), 'g');

const SAFE = /^(https?:\/\/|mailto:)/i;

/** @returns {{type: string, text?: string, href?: string, target?: string}[]} */
export function parseInline(text) {
  const out = [];
  const push = (token) => {
    const last = out[out.length - 1];
    if (token.type === 'text' && last && last.type === 'text') last.text += token.text;
    else if (token.type !== 'text' || token.text) out.push(token);
  };
  const s = String(text ?? '');
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    push({ type: 'text', text: s.slice(at, m.index) });
    at = m.index + m[0].length;
    if (m[1] !== undefined) push({ type: 'code', text: m[1] });
    else if (m[2] !== undefined) push({ type: 'bold', text: m[2] });
    else if (m[3] !== undefined) push({ type: 'wiki', target: m[3].trim(), text: (m[4] ?? m[3]).trim() });
    else if (m[5] !== undefined) push(SAFE.test(m[6]) ? { type: 'link', text: m[5], href: m[6] } : { type: 'text', text: m[0] });
    else if (m[7] !== undefined || m[8] !== undefined) push({ type: 'em', text: m[7] ?? m[8] });
    else {
      const url = m[9].replace(/[.,;:!?]+$/, '');
      push({ type: 'link', text: url, href: url });
      push({ type: 'text', text: m[9].slice(url.length) });
    }
  }
  push({ type: 'text', text: s.slice(at) });
  return out;
}
