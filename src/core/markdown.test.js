import { describe, it, expect } from 'vitest';
import { parseChecklist, setChecked } from './markdown.js';

const note = [
  '# Java basics',
  '',
  '- [ ] Collections',
  '  - [x] Streams',
  '* [X] Generics',
  '- plain bullet',
  '- [/] not a checkbox state we track',
  'Text with - [ ] inside',
].join('\n');

describe('parseChecklist', () => {
  it('finds checkbox lines with their line number, text and state', () => {
    expect(parseChecklist(note)).toEqual([
      { line: 2, text: 'Collections', checked: false },
      { line: 3, text: 'Streams', checked: true },
      { line: 4, text: 'Generics', checked: true },
    ]);
  });

  it('works with CRLF line endings', () => {
    expect(parseChecklist('- [ ] a\r\n- [x] b\r\n')).toEqual([
      { line: 0, text: 'a', checked: false },
      { line: 1, text: 'b', checked: true },
    ]);
  });
});

describe('setChecked', () => {
  it('changes only the box on that line', () => {
    const out = setChecked(note, 2, true);
    const lines = out.split('\n');
    expect(lines[2]).toBe('- [x] Collections');
    expect(out.replace('- [x] Collections', '- [ ] Collections')).toBe(note);
  });

  it('can untick, keeping indentation and bullet style', () => {
    expect(setChecked(note, 3, false).split('\n')[3]).toBe('  - [ ] Streams');
    expect(setChecked(note, 4, false).split('\n')[4]).toBe('* [ ] Generics');
  });

  it('keeps CRLF line endings', () => {
    expect(setChecked('- [ ] a\r\n- [ ] b\r\n', 1, true)).toBe('- [ ] a\r\n- [x] b\r\n');
  });

  it('refuses a line that is not a checkbox', () => {
    expect(() => setChecked(note, 5, true)).toThrow(/checkbox/);
  });
});
