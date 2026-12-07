// CSV tables on top of a Store. Missing files read as empty tables; the
// user's own columns and column order are kept.
import { parseCsv, formatCsv } from '../csv.js';

/**
 * @param {import('./port.js').Store} store
 * @param {string} path
 * @param {string[]} defaultHeader columns the app needs; added if missing
 */
export async function readTable(store, path, defaultHeader) {
  const text = await store.readText(path);
  if (text === null) return { header: [...defaultHeader], rows: [] };
  let parsed;
  try { parsed = parseCsv(text); } catch (e) { throw new Error(`${path}: ${e.message}`); }
  const header = [...parsed.header, ...defaultHeader.filter((h) => !parsed.header.includes(h))];
  const rows = parsed.rows.map((row) => {
    const full = { ...row };
    for (const h of header) if (!(h in full)) full[h] = '';
    return full;
  });
  return { header, rows };
}

export async function writeTable(store, path, header, rows) {
  await store.writeText(path, formatCsv(header, rows));
}
