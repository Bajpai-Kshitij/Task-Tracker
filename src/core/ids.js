// Short random ids like "t-7kq2m9xa". Never "max + 1": that collided in the
// old scripts when ids came from different files.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const LENGTH = 8;

/**
 * @param {string} prefix lowercase letters, e.g. 't' for task
 * @param {() => number} [random] injectable for tests
 * @param {Set<string>} [taken] ids already in use
 */
export function newId(prefix, random = Math.random, taken = new Set()) {
  if (!/^[a-z]+$/.test(prefix)) throw new Error(`id prefix must be lowercase letters, got "${prefix}"`);
  for (let attempt = 0; attempt < 100; attempt++) {
    let s = '';
    for (let i = 0; i < LENGTH; i++) s += ALPHABET[Math.floor(random() * ALPHABET.length)];
    const id = `${prefix}-${s}`;
    if (!taken.has(id)) return id;
  }
  throw new Error('Could not find a free id');
}
