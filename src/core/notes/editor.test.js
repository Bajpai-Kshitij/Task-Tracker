import { describe, it, expect } from 'vitest';
import { afterNewline, applyList, indentLines } from './editor.js';

// Helper: "|" marks the cursor (or two "|" a selection).
const parse = (s) => {
  const a = s.indexOf('|');
  const rest = s.slice(0, a) + s.slice(a + 1);
  const b = rest.indexOf('|');
  return b < 0 ? { text: rest, start: a, end: a } : { text: rest.slice(0, b) + rest.slice(b + 1), start: a, end: b };
};
const show = (r) => (r.start === r.end
  ? r.text.slice(0, r.start) + '|' + r.text.slice(r.start)
  : r.text.slice(0, r.start) + '|' + r.text.slice(r.start, r.end) + '|' + r.text.slice(r.end));

describe('afterNewline (Enter in a list)', () => {
  const enter = (s) => { const { text, start } = parse(s); const r = afterNewline(text, start); return r && show({ ...r, end: r.start }); };

  it('continues a checkbox list with an empty box', () => {
    expect(enter('- [x] milk\n|')).toBe('- [x] milk\n- [ ] |');
  });

  it('continues bullets and numbers, keeping indentation', () => {
    expect(enter('  * eggs\n|')).toBe('  * eggs\n  * |');
    expect(enter('9. nine\n|')).toBe('9. nine\n10. |');
  });

  it('keeps text that was after the cursor on the new item', () => {
    expect(enter('- [ ] buy\n|bread')).toBe('- [ ] buy\n- [ ] |bread');
  });

  it('ends the list when Enter is pressed on an empty item', () => {
    expect(enter('- [ ] milk\n- [ ] \n|')).toBe('- [ ] milk\n|');
    expect(enter('a\n- \n|')).toBe('a\n|');
  });

  it('does nothing for ordinary lines', () => {
    expect(enter('hello\n|')).toBeNull();
    expect(enter('|')).toBeNull();
  });
});

describe('applyList (toolbar)', () => {
  const apply = (s, kind) => { const { text, start, end } = parse(s); return show(applyList(text, start, end, kind)); };

  it('turns the current line into a checkbox, bullet or number', () => {
    expect(apply('buy |milk', 'task')).toBe('- [ ] buy |milk');
    expect(apply('buy |milk', 'bullet')).toBe('- buy |milk');
    expect(apply('buy |milk', 'number')).toBe('1. buy |milk');
  });

  it('switches between kinds and numbers several selected lines', () => {
    expect(apply('|- a\n- [x] b|\nc', 'number')).toBe('|1. a\n2. b|\nc');
  });

  it('removes the list when every selected line already has that kind', () => {
    expect(apply('- [ ] a|', 'task')).toBe('a|');
  });

  it('works on an empty note', () => {
    expect(apply('|', 'task')).toBe('- [ ] |');
  });
});

describe('indentLines', () => {
  const ind = (s, dir) => { const { text, start, end } = parse(s); return show(indentLines(text, start, end, dir)); };

  it('indents and outdents by two spaces', () => {
    expect(ind('- a\n- |b', 1)).toBe('- a\n  - |b');
    expect(ind('  - |b', -1)).toBe('- |b');
    expect(ind('- |b', -1)).toBe('- |b');
  });

  it('handles a selection across lines', () => {
    expect(ind('|- a\n- b|', 1)).toBe('|  - a\n  - b|');
  });
});
