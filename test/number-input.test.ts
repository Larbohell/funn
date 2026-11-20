import { describe, expect, it } from 'vitest';
import { formatTyping, normalizeNumber, parseTyped, type NumStyle } from '../src/lib/numberInput';

const nb: NumStyle = { decimals: 0, group: ' ', dec: ',' };
const nbRate: NumStyle = { ...nb, decimals: 2 };
const en: NumStyle = { decimals: 0, group: ',', dec: '.' };

/** "21|50000" → formats with the caret at "|", returns the result marked the same way. */
const typed = (marked: string, s: NumStyle) => {
  const caret = marked.indexOf('|');
  const r = formatTyping(marked.replace('|', ''), caret, s);
  return r.text.slice(0, r.caret) + '|' + r.text.slice(r.caret);
};

describe('formatTyping', () => {
  it('groups thousands while typing and keeps the caret after the typed digit', () => {
    expect(typed('2150000|', nb)).toBe('2 150 000|');
    expect(typed('215|0000', nb)).toBe('2 15|0 000');
    expect(typed('2 1500|00', nb)).toBe('2 150 0|00');
    expect(typed('|2150000', nb)).toBe('|2 150 000');
    expect(typed('1 2345|', en)).toBe('12,345|');
  });
  it('keeps the caret by the same digit after a deletion regroups', () => {
    // "2 150 000" with the 1 deleted
    expect(typed('2 |50 000', nb)).toBe('2|50 000');
    expect(typed('1| 000', nb)).toBe('1| 000');
    expect(typed('1|000', nb)).toBe('1| 000');
  });
  it('drops letters and stray marks, and leading zeros', () => {
    expect(typed('12a3|', nb)).toBe('123|');
    expect(typed('007|', nb)).toBe('7|');
    expect(typed('0|', nb)).toBe('0|');
    expect(typed('5,|', nb)).toBe('5|');
  });
  it('lets rate fields have a decimal comma, and turns a typed point into one', () => {
    expect(typed('5,1|', nbRate)).toBe('5,1|');
    expect(typed('5.10|', nbRate)).toBe('5,10|');
    expect(typed('5,109|', nbRate)).toBe('5,10|');
    expect(typed(',5|', nbRate)).toBe('0,5|');
    expect(typed('5,1,2|', nbRate)).toBe('5,12|');
  });
});

describe('normalizeNumber (paste)', () => {
  it('reads amounts written in many ways', () => {
    expect(normalizeNumber('kr 2.150.000', nb)).toBe('2150000');
    expect(normalizeNumber('2 150 000,-', nb)).toBe('2150000');
    expect(normalizeNumber('2 150 000 kr', nb)).toBe('2150000');
    expect(normalizeNumber('NOK 2,150,000', nb)).toBe('2150000');
    expect(normalizeNumber('2 150 000,50', nb)).toBe('2150001');
    expect(normalizeNumber('2.150', nb)).toBe('2150');
    expect(normalizeNumber('hello', nb)).toBe('');
  });
  it('keeps decimals for rate fields', () => {
    expect(normalizeNumber('4,89 %', nbRate)).toBe('4,89');
    expect(normalizeNumber('4.89%', nbRate)).toBe('4,89');
    expect(normalizeNumber('4,125', nbRate)).toBe('4,12');
  });
});

describe('parseTyped', () => {
  it('gives back the plain number', () => {
    expect(parseTyped('2 150 000', nb)).toBe(2150000);
    expect(parseTyped('5,10', nbRate)).toBe(5.1);
    expect(parseTyped('12,345', en)).toBe(12345);
    expect(parseTyped('', nb)).toBeUndefined();
  });
  it('parseInput follows the language', async () => {
    const { setLocale } = await import('../src/lib/i18n');
    const { parseInput } = await import('../src/lib/format');
    setLocale('en');
    expect(parseInput('4,990,000')).toBe(4990000);
    expect(parseInput('4.5')).toBe(4.5);
    setLocale('nb');
    expect(parseInput('4 990 000')).toBe(4990000);
    expect(parseInput('4,5')).toBe(4.5);
  });
});
