/**
 * Search cards that Finn draws with two photos side by side can be shown as a
 * regular card instead: one photo, as wide as the others. The user's choice is
 * kept per home, on this device only, under one storage key.
 *
 * The layout is changed with a style sheet only (never Finn's elements), so it
 * can be in place before the page is first painted, and before Finn's own
 * scripts take over the page, without upsetting them.
 *
 * Kept free of UI code: the small script that runs at page start imports it.
 */
import { browser } from 'wxt/browser';

export const WIDE_KEY = 'wideCards';
/** Plenty for a long search, and keeps the style sheet small; the oldest go first. */
const MAX = 500;

const ID = /^\d{5,12}$/;

export function cleanIds(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ID.test(x)) : [];
}

export async function wideIds(): Promise<string[]> {
  const r = await browser.storage.local.get(WIDE_KEY);
  return cleanIds(r[WIDE_KEY]);
}

export async function setWide(id: string, on: boolean): Promise<void> {
  if (!ID.test(id)) return;
  const ids = (await wideIds()).filter((x) => x !== id);
  if (on) ids.push(id);
  await browser.storage.local.set({ [WIDE_KEY]: ids.slice(-MAX) });
}

/** Finn's photo boxes in a card: its own divs that hold a photo directly. */
export const PHOTO_BOX = ':scope > div:has(> img)';

/** A card with more than one photo box side by side. */
export function isTwinCard(article: Element): boolean {
  return article.querySelectorAll(PHOTO_BOX).length > 1;
}

/**
 * The style for the widened cards: the card lays out like a regular one, and
 * every photo box after the first is left out. Rules are matched on the
 * card's own link, so they hold whatever order Finn puts the cards in.
 */
export function wideCss(ids: string[]): string {
  if (!ids.length) return '';
  const cards = ids.map((id) => `article:has(> a.sf-search-ad-link[href$="finnkode=${id}"])`).join(',\n');
  return `:is(${cards}) { display: block !important; }
:is(${cards}) > div:has(> img) ~ div:has(> img) { display: none !important; }`;
}

/** Finn's own sizes for a regular card's photo, so a widened photo is sharp. */
export const WIDE_SIZES = '(min-width: 1300px) 625px, (min-width: 1025px) 645px, (min-width: 768px) 33vw, 100vw';
