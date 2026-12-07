import { describe, it, expect } from 'vitest';
import { parseCsv, formatCsv } from './csv.js';

describe('parseCsv', () => {
  it('reads rows as objects keyed by header', () => {
    const { header, rows } = parseCsv('id,title\n1,Read chapter 3\n2,Practice queues\n');
    expect(header).toEqual(['id', 'title']);
    expect(rows).toEqual([
      { id: '1', title: 'Read chapter 3' },
      { id: '2', title: 'Practice queues' },
    ]);
  });

  it('keeps commas inside quoted titles (old script split them)', () => {
    const { rows } = parseCsv('id,title,done\n1,"Trees, graphs and heaps",\n');
    expect(rows[0]).toEqual({ id: '1', title: 'Trees, graphs and heaps', done: '' });
  });

  it('handles escaped quotes, newlines in quotes, CRLF and a BOM', () => {
    const text = '﻿title,notes\r\n"Say ""hi""","line one\nline two"\r\n';
    expect(parseCsv(text).rows).toEqual([{ title: 'Say "hi"', notes: 'line one\nline two' }]);
  });

  it('fills missing cells with empty strings and skips blank lines', () => {
    const { rows } = parseCsv('a,b,c\n1\n\n2,3,4\n');
    expect(rows).toEqual([{ a: '1', b: '', c: '' }, { a: '2', b: '3', c: '4' }]);
  });

  it('keeps cells beyond the header under _extra, so nothing is lost', () => {
    const { rows } = parseCsv('a,b\n1,2,3\n');
    expect(rows[0]).toEqual({ a: '1', b: '2', _extra: ['3'] });
  });

  it('returns no header for empty text', () => {
    expect(parseCsv('')).toEqual({ header: [], rows: [] });
  });

  it('fails on an unclosed quote instead of guessing', () => {
    expect(() => parseCsv('title\n"never closed\n')).toThrow(/quote/);
  });
});

describe('formatCsv', () => {
  it('quotes only fields that need it and ends with a newline', () => {
    const text = formatCsv(['id', 'title'], [
      { id: '1', title: 'plain' },
      { id: '2', title: 'a, b' },
      { id: '3', title: 'say "x"' },
    ]);
    expect(text).toBe('id,title\n1,plain\n2,"a, b"\n3,"say ""x"""\n');
  });

  it('round-trips through parseCsv, including unknown columns and extras', () => {
    const original = 'title,mine\n"x, y",keep\n1,2,3\n';
    const { header, rows } = parseCsv(original);
    expect(formatCsv(header, rows)).toBe(original);
  });

  it('writes missing fields as empty', () => {
    expect(formatCsv(['a', 'b'], [{ a: '1' }])).toBe('a,b\n1,\n');
  });
});
