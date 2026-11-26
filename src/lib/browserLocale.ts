import type { Locale } from './types';

const NORWEGIAN = /^(nb|nn|no)\b/i;

/**
 * The language a new install starts in: bokmål when the browser is in
 * Norwegian (its own language, or the first language the user prefers for
 * web pages), English otherwise. Only used once, on install; after that the
 * choice lives in Settings.
 */
export function browserLocale(uiLanguage: string | undefined, preferred: readonly string[] | undefined): Locale {
  if (uiLanguage && NORWEGIAN.test(uiLanguage)) return 'nb';
  const first = preferred?.[0];
  if (first && NORWEGIAN.test(first)) return 'nb';
  return 'en';
}
