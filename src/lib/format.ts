import { getLocale } from './i18n';

export const tag = () => (getLocale() === 'nb' ? 'nb-NO' : 'en-GB');

// Building an Intl formatter costs far more than using one (search pages format
// hundreds of prices and viewing times), so each locale + options pair is built once.
const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
export function numberFormat(locale: string, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `n|${locale}|${JSON.stringify(opts)}`;
  let f = formatters.get(key) as Intl.NumberFormat | undefined;
  if (!f) formatters.set(key, (f = new Intl.NumberFormat(locale, opts)));
  return f;
}
export function dateFormat(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `d|${locale}|${JSON.stringify(opts)}`;
  let f = formatters.get(key) as Intl.DateTimeFormat | undefined;
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(locale, opts)));
  return f;
}

/** 4990000 → "4 990 000 kr" (nb) or "NOK 4,990,000" (en). */
export function kr(n: number | undefined | null, opts: { round?: number } = {}): string {
  if (n == null || !Number.isFinite(n)) return '–';
  const step = opts.round ?? 1;
  const v = Math.round(n / step) * step;
  const s = numberFormat(tag(), { maximumFractionDigits: 0 }).format(v);
  // No-break spaces: "NOK" or "kr" never ends up alone at the end of a line.
  return getLocale() === 'nb' ? `${s}\u00a0kr` : `NOK\u00a0${s}`;
}

/** Number without currency, for inputs and tables. */
export function amount(n: number | undefined | null, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return numberFormat(tag(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function pct(n: number | undefined | null, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return `${numberFormat(tag(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)}\u00a0%`;
}

export function sqm(n: number | undefined | null): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return `${amount(n)}\u00a0m²`;
}

export function date(ts: number | string | undefined, withTime = false): string {
  if (ts == null) return '–';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '–';
  return dateFormat(tag(), {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(d);
}

/** Viewing times, always in Norwegian time (as Finn shows them), wherever the
 *  computer's clock is set. */
export function weekdayTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return dateFormat(tag(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).format(d);
}

/** Parses what a person types into a money/number field: "4 990 000", "4,5", "4.5". */
export function parseInput(s: string): number | undefined {
  const t = s.replace(/[\s  ]/g, '').replace(/kr|nok|%/gi, '').replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Finn sometimes ships neighbourhoods in capitals ("EVJE/SANDVIKA"). */
function tidyPlace(s: string): string {
  if (s !== s.toLocaleUpperCase('nb') || !/\p{Lu}{3}/u.test(s)) return s;
  return s.toLocaleLowerCase('nb').replace(/(^|[\s/-])(\p{L})/gu, (_, sep, c) => sep + c.toLocaleUpperCase('nb'));
}

/** "Juvik, Kleppestø": distinct, tidied place names. */
export function placeLine(...parts: (string | undefined | null)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    const v = tidyPlace(p.trim());
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out.join(', ');
}

/** "september", or "september 2025" when it isn't this year. */
export function monthYear(ts: number | string | undefined): string {
  if (ts == null) return '–';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '–';
  return dateFormat(tag(), {
    month: 'long',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  }).format(d);
}

/**
 * Some listings shout their address ("FROSTVEIEN 17"). Only a string with no
 * lower-case letters at all is changed: each word gets a capital first letter,
 * and letters right after a number stay as they are ("17B").
 */
export function tidyCaps(s: string | undefined): string | undefined {
  if (!s || /\p{Ll}/u.test(s) || (s.match(/\p{Lu}/gu)?.length ?? 0) < 3) return s;
  return s.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, pre, c) => pre + c.toUpperCase()).replace(/(\d)(\p{L}+)\b/gu, (_, d, l) => d + l.toUpperCase());
}
