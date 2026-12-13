// Text editing helpers for the note editor: continuing lists on Enter,
// list buttons (bullet / number / checkbox) and indent / outdent.
// All work on (text, selectionStart, selectionEnd) and return the same.

const PREFIX = /^(\s*)(?:([-*+])\s\[( |x|X)\](?:\s|$)|([-*+])\s|(\d+)([.)])\s)/;

/** @returns {{indent: string, kind: 'task'|'bullet'|'number', marker: string, num: number, sep: string, length: number, rest: string}|null} */
function parseLine(line) {
  const m = PREFIX.exec(line);
  if (!m) return null;
  const base = { indent: m[1], length: m[0].length, rest: line.slice(m[0].length) };
  if (m[2]) return { ...base, kind: 'task', marker: m[2] };
  if (m[4]) return { ...base, kind: 'bullet', marker: m[4] };
  return { ...base, kind: 'number', num: Number(m[5]), sep: m[6] };
}

/**
 * Call after a newline was typed at `pos - 1`. Continues the list from the
 * line above, or ends the list if that item was empty. null = not a list.
 */
export function afterNewline(text, pos) {
  if (pos < 1 || text[pos - 1] !== '\n') return null;
  const lineStart = text.lastIndexOf('\n', pos - 2) + 1;
  const p = parseLine(text.slice(lineStart, pos - 1));
  if (!p) return null;
  if (p.rest.trim() === '') {
    return { text: text.slice(0, lineStart) + text.slice(pos), start: lineStart };
  }
  const prefix = p.indent + (p.kind === 'task' ? `${p.marker} [ ] ` : p.kind === 'bullet' ? `${p.marker} ` : `${p.num + 1}${p.sep} `);
  return { text: text.slice(0, pos) + prefix + text.slice(pos), start: pos + prefix.length };
}

/** Lines touched by [start, end], with their offsets. */
function linesIn(text, start, end) {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  let to = text.indexOf('\n', end);
  if (to < 0) to = text.length;
  return { from, to, lines: text.slice(from, to).split('\n') };
}

/** Rewrites the touched lines and maps the selection through the change. */
function rewrite(text, start, end, change) {
  const { from, to, lines } = linesIn(text, start, end);
  const out = lines.map(change); // each: { line, oldPre, newPre }
  const mapPos = (pos, role) => {
    let oldAt = from;
    let newAt = from;
    for (let i = 0; i < lines.length; i++) {
      const lineEnd = oldAt + lines[i].length;
      if (pos <= lineEnd || i === lines.length - 1) {
        const o = pos - oldAt;
        const { oldPre, newPre } = out[i];
        if (o > oldPre) return newAt + o - oldPre + newPre;
        if (role === 'start' && o === 0) return newAt;
        return newAt + newPre;
      }
      oldAt = lineEnd + 1;
      newAt += out[i].line.length + 1;
    }
    return pos;
  };
  const collapsed = start === end;
  const newStart = mapPos(start, collapsed ? 'cursor' : 'start');
  const newEnd = collapsed ? newStart : mapPos(end, 'end');
  return { text: text.slice(0, from) + out.map((o) => o.line).join('\n') + text.slice(to), start: newStart, end: newEnd };
}

/** Toolbar: make the touched lines checkboxes / bullets / numbers, or undo it. */
export function applyList(text, start, end, kind) {
  const { lines } = linesIn(text, start, end);
  const parsed = lines.map(parseLine);
  const removing = parsed.every((p) => p && p.kind === kind);
  let n = 0;
  return rewrite(text, start, end, (line, i) => {
    const p = parsed[i];
    const indent = p ? p.indent : (/^\s*/.exec(line)[0]);
    const body = p ? p.rest : line.slice(indent.length);
    const oldPre = p ? p.length : indent.length;
    const marker = removing ? '' : kind === 'task' ? '- [ ] ' : kind === 'bullet' ? '- ' : `${++n}. `;
    return { line: indent + marker + body, oldPre, newPre: indent.length + marker.length };
  });
}

/** Indent (dir 1) or outdent (dir -1) the touched lines by two spaces. */
export function indentLines(text, start, end, dir) {
  return rewrite(text, start, end, (line) => {
    const lead = /^\s*/.exec(line)[0].length;
    if (dir > 0) return { line: `  ${line}`, oldPre: 0, newPre: 2 };
    const cut = line.startsWith('\t') ? 1 : Math.min(2, lead);
    return { line: line.slice(cut), oldPre: cut, newPre: 0 };
  });
}
