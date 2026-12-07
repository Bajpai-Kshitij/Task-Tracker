import { describe, it, expect } from 'vitest';
import { newId } from './ids.js';

describe('newId', () => {
  it('is a prefix plus 8 base-36 characters', () => {
    expect(newId('t')).toMatch(/^t-[0-9a-z]{8}$/);
  });

  it('is deterministic with an injected random source', () => {
    const fixed = () => 0.5;
    expect(newId('t', fixed)).toBe(newId('t', fixed));
  });

  it('does not repeat across many calls', () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId('t')));
    expect(ids.size).toBe(5000);
  });

  it('can avoid ids already in use', () => {
    let n = 0;
    const seq = () => [0.1, 0.1, 0.2][n++ % 3];
    const first = newId('t', seq);
    n = 0;
    expect(newId('t', seq, new Set([first]))).not.toBe(first);
  });

  it('rejects a prefix that is not lowercase letters', () => {
    expect(() => newId('T-1')).toThrow(/prefix/);
  });
});
