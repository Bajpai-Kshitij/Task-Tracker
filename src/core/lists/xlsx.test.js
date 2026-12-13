import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { readXlsx } from './xlsx.js';

// A tiny .xlsx built in the test (shared strings, an inline string, numbers, a gap).
function makeXlsx() {
  return zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Topics" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>Topic</t></si><si><t>Done</t></si><si><r><t>Trees, </t></r><r><t>graphs</t></r></si><si><t>A &amp; B</t></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet><sheetData>'
      + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
      + '<row r="2"><c r="A2" t="s"><v>2</v></c></row>'
      + '<row r="4"><c r="A4" t="s"><v>3</v></c><c r="C4"><v>42</v></c></row>'
      + '<row r="5"><c r="B5" t="inlineStr"><is><t>inline</t></is></c></row>'
      + '</sheetData></worksheet>',
    ),
  });
}

describe('readXlsx', () => {
  it('reads the first sheet into a header and rows, keeping cell positions', () => {
    expect(readXlsx(makeXlsx())).toEqual({
      header: ['Topic', 'Done', ''],
      rows: [['Trees, graphs', '', ''], ['A & B', '', '42'], ['', 'inline', '']],
    });
  });

  it('fails clearly on something that is not an xlsx file', () => {
    expect(() => readXlsx(strToU8('not a zip'))).toThrow(/Excel/);
  });
});
