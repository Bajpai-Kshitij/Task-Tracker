import { describe, it, expect } from 'vitest';
import { parseBlocks, parseInline } from './blocks.js';

describe('parseBlocks', () => {
  it('reads headings, tasks, bullets, numbered items, quotes, rules and paragraphs with line numbers', () => {
    const text = [
      '# Title', '', 'Some text', 'continues here', '', '- [ ] todo', '  - [x] done', '* bullet', '1. first',
      '> quoted', '---', '## Sub',
    ].join('\n');
    expect(parseBlocks(text)).toEqual([
      { type: 'heading', level: 1, text: 'Title', line: 0 },
      { type: 'para', text: 'Some text\ncontinues here', line: 2 },
      { type: 'task', checked: false, text: 'todo', indent: 0, line: 5 },
      { type: 'task', checked: true, text: 'done', indent: 1, line: 6 },
      { type: 'bullet', text: 'bullet', indent: 0, ordered: false, line: 7 },
      { type: 'bullet', text: 'first', indent: 0, ordered: true, number: '1', line: 8 },
      { type: 'quote', text: 'quoted', line: 9 },
      { type: 'hr', line: 10 },
      { type: 'heading', level: 2, text: 'Sub', line: 11 },
    ]);
  });

  it('keeps fenced code as is', () => {
    expect(parseBlocks('```js\nconst a = 1; # not a heading\n- not a list\n```\nafter')).toEqual([
      { type: 'code', lang: 'js', text: 'const a = 1; # not a heading\n- not a list', line: 0 },
      { type: 'para', text: 'after', line: 4 },
    ]);
  });

  it('closes an unterminated code fence at the end', () => {
    expect(parseBlocks('```\nx')).toEqual([{ type: 'code', lang: '', text: 'x', line: 0 }]);
  });

  it('skips YAML front matter and handles CRLF', () => {
    expect(parseBlocks('---\nweek_start: 2026-12-07\n---\r\n# Hi\r\n')).toEqual([
      { type: 'heading', level: 1, text: 'Hi', line: 3 },
    ]);
  });
});

describe('parseInline', () => {
  it('splits bold, italics, code, links, bare URLs and wiki links', () => {
    expect(parseInline('**bold** and *it* `x*y` [site](https://a.org) see https://b.org/p?q=1, [[To watch|list]]')).toEqual([
      { type: 'bold', text: 'bold' },
      { type: 'text', text: ' and ' },
      { type: 'em', text: 'it' },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'x*y' },
      { type: 'text', text: ' ' },
      { type: 'link', text: 'site', href: 'https://a.org' },
      { type: 'text', text: ' see ' },
      { type: 'link', text: 'https://b.org/p?q=1', href: 'https://b.org/p?q=1' },
      { type: 'text', text: ', ' },
      { type: 'wiki', target: 'To watch', text: 'list' },
    ]);
  });

  it('only makes http, https and mailto links clickable', () => {
    expect(parseInline('[x](javascript:alert(1))')).toEqual([{ type: 'text', text: '[x](javascript:alert(1))' }]);
    expect(parseInline('[mail](mailto:a@b.org)')).toEqual([{ type: 'link', text: 'mail', href: 'mailto:a@b.org' }]);
  });

  it('returns plain text when there is nothing special', () => {
    expect(parseInline('just words')).toEqual([{ type: 'text', text: 'just words' }]);
    expect(parseInline('')).toEqual([]);
  });
});
