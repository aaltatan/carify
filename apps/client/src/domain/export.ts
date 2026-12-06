/** Files a car's records are exported to: a CSV for spreadsheets and a printable HTML page. */

/** Excel reads a CSV as UTF-8 (Arabic included) only when it starts with a byte order mark. */
const BOM = '﻿';

const NUMBER = /^-?\d+(\.\d+)?$/;

/** A cell, quoted when needed. Text a spreadsheet would run as a formula gets a leading '. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !NUMBER.test(value) ? `'${value}` : value;

  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return BOM + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export type Sheet = {
  lang: string;
  dir: 'ltr' | 'rtl';
  title: string;
  /** Label and value pairs under the title, such as the VIN and the plate. */
  facts: [string, string][];
  head: string[];
  rows: string[][];
  /** The last row, under the table: a label and a value for the last column. */
  total: [string, string];
};

/** A self-contained page that any browser opens, prints or saves as PDF. Every text is escaped. */
export function sheetHtml(sheet: Sheet): string {
  const e = escapeHtml;

  const tr = (cells: string[], tag: 'td' | 'th') => `<tr>${cells.map((c) => `<${tag}>${e(c)}</${tag}>`).join('')}</tr>`;

  const width = sheet.head.length;

  return `<!DOCTYPE html>
<html lang="${e(sheet.lang)}" dir="${sheet.dir}">
<head>
<meta charset="utf-8">
<title>${e(sheet.title)}</title>
<style>
body { font-family: system-ui, "Segoe UI", Tahoma, sans-serif; margin: 2rem; color: #111; }
h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0 0 1.5rem; }
dt { color: #555; }
dd { margin: 0; }
table { border-collapse: collapse; width: 100%; font-size: 0.9rem; }
th, td { border-bottom: 1px solid #ddd; padding: 0.4rem 0.5rem; text-align: start; vertical-align: top; }
th { border-bottom: 2px solid #111; }
tfoot td { font-weight: 600; border-bottom: 0; }
</style>
</head>
<body>
<h1>${e(sheet.title)}</h1>
<dl>${sheet.facts.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}</dl>
<table>
<thead>${tr(sheet.head, 'th')}</thead>
<tbody>${sheet.rows.map((row) => tr(row, 'td')).join('')}</tbody>
<tfoot><tr><td colspan="${width - 1}">${e(sheet.total[0])}</td><td>${e(sheet.total[1])}</td></tr></tfoot>
</table>
</body>
</html>
`;
}
