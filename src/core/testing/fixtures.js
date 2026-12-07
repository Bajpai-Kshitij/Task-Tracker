// Test helpers. All titles and dates here are invented.
import { createMemoryStore } from '../store/memoryStore.js';
import { parseRules } from '../rules/rules.js';
import { parseCsv } from '../csv.js';

/** A memory store pre-filled with `files` ({path: text}). */
export async function storeWith(files = {}) {
  const store = createMemoryStore();
  for (const [path, text] of Object.entries(files)) await store.writeText(path, text);
  return store;
}

/** Rules from YAML text; fails the test on mistakes. */
export function rulesFrom(text = '') {
  const { rules, errors } = parseRules(text);
  if (errors.length) throw new Error(JSON.stringify(errors));
  return rules;
}

/** Rows of a CSV file in the store (empty if missing). */
export async function rowsOf(store, path) {
  const text = await store.readText(path);
  return text === null ? [] : parseCsv(text).rows;
}

/** Counter-based random source so ids are predictable. */
export function seqRandom() {
  let n = 0;
  return () => ((n++ * 7919) % 1000) / 1000;
}
