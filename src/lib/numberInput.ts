import { getLocale } from './i18n';

/**
 * Live grouping for number fields: "2150000" shows as "2 150 000" while it is
 * typed, with the caret kept next to the same digit. Pure functions, so the
 * rules can be unit tested; the input itself is NumberInput in ui/.
 */
export interface NumStyle {
  /** Digits allowed after the decimal separator (0 = whole numbers). */
  decimals: number;
  group: string;
  dec: string;
}

export function numStyle(decimals = 0): NumStyle {
  // Norwegian groups with a space and uses a decimal comma. A plain space (not
  // the no-break space Intl gives) so what people copy out pastes anywhere.
  return getLocale() === 'en' ? { decimals, group: ',', dec: '.' } : { decimals, group: ' ', dec: ',' };
}

const isDigit = (c: string) => c >= '0' && c <= '9';

function groupInt(digits: string, group: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += group;
    out += digits[i];
  }
  return out;
}

/**
 * Reformats what is in the field and says where the caret goes. Only digits
 * and one decimal separator count; the caret lands after the same number of
 * those as it had before, so spaces coming and going never move it.
 */
export function formatTyping(text: string, caret: number, s: NumStyle): { text: string; caret: number } {
  // With a decimal comma, a lone typed point means the same thing (a numeric
  // keypad or an English keyboard gives "."), as long as there is no comma.
  let src = text;
  if (s.decimals > 0 && s.dec === ',' && !src.includes(',') && src.split('.').length === 2) src = src.replace('.', ',');

  let int = '';
  let frac = '';
  let hasDec = false;
  let kept = 0; // significant characters before the caret
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    let keep = false;
    if (isDigit(c)) {
      if (!hasDec) {
        int += c;
        keep = true;
      } else if (frac.length < s.decimals) {
        frac += c;
        keep = true;
      }
    } else if (c === s.dec && s.decimals > 0 && !hasDec) {
      hasDec = true;
      keep = true;
    }
    if (keep && i < caret) kept++;
  }
  // Leading zeros go ("007" is 7), but a lone 0 or "0,5" stays.
  const lead = int.length > 1 ? Math.min(int.match(/^0*/)![0].length, int.length - 1) : 0;
  if (lead) {
    int = int.slice(lead);
    kept = Math.max(0, kept - lead);
  }
  if (hasDec && !int) {
    int = '0';
    kept++;
  }

  const out = groupInt(int, s.group) + (hasDec ? s.dec + frac : '');
  let pos = 0;
  for (let seen = 0; pos < out.length && seen < kept; pos++) if (out[pos] !== s.group) seen++;
  return { text: out, caret: pos };
}

/**
 * Turns anything a person might paste or type into plain number text in the
 * field's own style: "kr 2.150.000", "2 150 000,-", "4.5 %" all work.
 * Returns '' when there is no number in it.
 */
export function normalizeNumber(raw: string, s: NumStyle): string {
  let t = raw
    .replace(/[\s   ']/g, '')
    .replace(/kr\.?|nok|%|,-$/gi, '')
    .replace(/[−–]/g, '-')
    .replace(/^-/, '');
  if (!/\d/.test(t)) return '';
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;
  // Which mark is the decimal one? The last of two different marks. A single
  // mark is decimal in a field that takes decimals and writes them that way;
  // otherwise it is grouping when exactly three digits follow ("2.150" is two
  // thousand) and decimal when not ("2 150 000,50").
  let decMark = '';
  if (commas && dots) decMark = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
  else if (commas + dots === 1) {
    const m = commas ? ',' : '.';
    const after = t.length - t.indexOf(m) - 1;
    decMark = (s.decimals > 0 && m === s.dec) || after !== 3 ? m : '';
  }
  let int = t;
  let frac = '';
  if (decMark) {
    const at = t.lastIndexOf(decMark);
    int = t.slice(0, at);
    frac = t.slice(at + 1);
  }
  int = int.replace(/\D/g, '');
  frac = frac.replace(/\D/g, '');
  if (s.decimals === 0) {
    const n = Math.round(Number(`${int || '0'}.${frac || '0'}`));
    return Number.isFinite(n) ? String(n) : '';
  }
  frac = frac.slice(0, s.decimals);
  return (int || '0') + (frac ? s.dec + frac : '');
}

/** The number in a field's text, or undefined when it is empty or unclear. */
export function parseTyped(text: string, s: NumStyle): number | undefined {
  const plain = normalizeNumber(text, { ...s, decimals: Math.max(s.decimals, 6) });
  if (!plain) return undefined;
  const n = Number(plain.replace(s.dec, '.'));
  return Number.isFinite(n) ? n : undefined;
}
