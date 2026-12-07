// Markdown checklists: "- [ ] item", "* [x] item", any indentation.
// Only ' ', 'x' and 'X' count as checkbox states.

const BOX = /^(\s*[-*+]\s+\[)([ xX])(\](?:\s+(.*))?)$/;

function splitLines(text) {
  return text.split('\n').map((raw) => {
    const cr = raw.endsWith('\r');
    return { body: cr ? raw.slice(0, -1) : raw, cr };
  });
}

/** @returns {{line: number, text: string, checked: boolean}[]} */
export function parseChecklist(text) {
  const items = [];
  splitLines(text).forEach(({ body }, line) => {
    const m = BOX.exec(body);
    if (m) items.push({ line, text: (m[4] ?? '').trim(), checked: m[2] !== ' ' });
  });
  return items;
}

/** Returns `text` with the checkbox on `line` set; every other byte unchanged. */
export function setChecked(text, line, checked) {
  const lines = splitLines(text);
  const target = lines[line];
  const m = target && BOX.exec(target.body);
  if (!m) throw new Error(`Line ${line + 1} is not a checkbox`);
  target.body = m[1] + (checked ? 'x' : ' ') + m[3];
  return lines.map(({ body, cr }) => body + (cr ? '\r' : '')).join('\n');
}
