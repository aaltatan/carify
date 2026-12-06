import { expect, test } from 'vitest';

import { escapeHtml, sheetHtml, toCsv } from './export';

test('a csv starts with a byte order mark and ends rows with CRLF', () => {
  expect(toCsv([['a', 'b'], ['1', '2']])).toBe('﻿a,b\r\n1,2\r\n');
});

test('commas, quotes and line breaks are quoted', () => {
  expect(toCsv([['a,b', 'say "hi"', 'two\nlines']])).toBe('﻿"a,b","say ""hi""","two\nlines"\r\n');
});

test('arabic text passes through unchanged', () => {
  expect(toCsv([['زيت المحرك']])).toBe('﻿زيت المحرك\r\n');
});

test('text that a spreadsheet would run as a formula is defused, numbers are not', () => {
  expect(toCsv([['=SUM(A1)', '+1 555', '@x', '-12.5', '-']])).toBe("﻿'=SUM(A1),'+1 555,'@x,-12.5,'-\r\n");
});

test('html special characters are escaped', () => {
  expect(escapeHtml(`<b>"Tom's" & co</b>`)).toBe('&#60;b&#62;&#34;Tom&#39;s&#34; &#38; co&#60;/b&#62;');
});

test('the sheet escapes every text and sets the direction', () => {
  const html = sheetHtml({
    lang: 'ar',
    dir: 'rtl',
    title: '<script>alert(1)</script>',
    facts: [['VIN', 'JT<1>']],
    head: ['Date', 'Cost'],
    rows: [['2026-01-01', '$5 & up']],
    total: ['Total', '$5'],
  });

  expect(html).toContain('<html lang="ar" dir="rtl">');

  expect(html).not.toContain('<script>');

  expect(html).toContain('JT&#60;1&#62;');

  expect(html).toContain('<td>$5 &#38; up</td>');

  expect(html).toContain('<td colspan="1">Total</td><td>$5</td>');
});
