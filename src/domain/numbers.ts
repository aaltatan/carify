const DIGITS: Record<string, string> = {};

for (let i = 0; i < 10; i++) {
  DIGITS[String.fromCharCode(0x0660 + i)] = String(i);

  DIGITS[String.fromCharCode(0x06f0 + i)] = String(i);
}

/**
 * Parses what a user types in English or Arabic: Arabic-Indic and Persian digits, '٫' as the
 * decimal mark, '٬' as the thousands mark, and '،' read like a Latin ','. A Latin ',' is a thousands mark when a '.' is present
 * or exactly three digits follow it, otherwise a decimal mark.
 */
export function parseLocaleNumber(input: string): number | null {
  let text = input
    .trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => DIGITS[digit])
    .replace(/٬/g, '')
    .replace(/٫/g, '.')
    .replace(/،/g, ',');

  if (!text.includes('.') && /^\d+,\d{1,2}$|^\d+,\d{4,}$/.test(text)) {
    text = text.replace(',', '.');
  }

  text = text.replace(/,/g, '');

  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    return null;
  }

  return Number(text);
}
