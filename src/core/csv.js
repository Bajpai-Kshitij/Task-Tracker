// RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines.
// Rows become objects keyed by header; cells past the header go to `_extra`
// so a hand-edited file round-trips without losing anything.

function parseRecords(text) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false; // inside quotes
  let wasQuoted = false; // current field started with a quote
  let lastWasQuoted = false; // the record just ended had a quoted last field
  let i = 0;

  const endField = () => { record.push(field); field = ''; wasQuoted = false; };
  const endRecord = () => {
    endField();
    const blank = record.length === 1 && record[0] === '' && !lastWasQuoted;
    if (!blank) records.push(record);
    record = [];
  };

  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { quoted = true; wasQuoted = true; i++; continue; }
    if (c === ',') { endField(); i++; continue; }
    if (c === '\r' && text[i + 1] === '\n') { i++; continue; }
    if (c === '\n') { lastWasQuoted = wasQuoted; endRecord(); i++; continue; }
    field += c; i++;
  }
  if (quoted) throw new Error('CSV has an unclosed quote');
  if (field !== '' || record.length > 0 || wasQuoted) { lastWasQuoted = wasQuoted; endRecord(); }
  return records;
}

/**
 * @param {string} text
 * @returns {{header: string[], rows: Record<string, any>[]}}
 */
export function parseCsv(text) {
  const records = parseRecords(text.replace(/^﻿/, ''));
  if (records.length === 0) return { header: [], rows: [] };
  const [header, ...body] = records;
  const rows = body.map((cells) => {
    const row = {};
    header.forEach((name, i) => { row[name] = cells[i] ?? ''; });
    if (cells.length > header.length) row._extra = cells.slice(header.length);
    return row;
  });
  return { header, rows };
}

function escape(value) {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {string[]} header
 * @param {Record<string, any>[]} rows
 */
export function formatCsv(header, rows) {
  const lines = [header.map(escape).join(',')];
  for (const row of rows) {
    const cells = header.map((h) => escape(row[h]));
    if (Array.isArray(row._extra)) cells.push(...row._extra.map(escape));
    lines.push(cells.join(','));
  }
  return lines.join('\n') + '\n';
}
