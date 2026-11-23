/**
 * Search cards that Finn draws with two small photos side by side can be
 * shown like the others: one big photo. One choice for all such cards
 * (Settings.twinPhotos), asked on the first one the user meets (TwinAsk).
 *
 * The layout is changed with a style sheet only (never Finn's elements), so it
 * can be in place before the page is first painted, and before Finn's own
 * scripts take over the page, without upsetting them.
 *
 * Kept free of UI code: the small script that runs at page start imports it.
 */

/** Finn's photo boxes in a card: its own divs that hold a photo directly. */
export const PHOTO_BOX = ':scope > div:has(> img)';

/**
 * Finn's photo boxes by their class (16:9 boxes), for the style sheet: CSS
 * can't nest :has(), so "a div holding a photo" can't be said there.
 */
const BOX_CSS = 'div[class*="aspect-"]';
/** A search card with more than one photo box side by side. */
export const TWIN_CARD = `article:has(> a.sf-search-ad-link):has(> ${BOX_CSS} ~ ${BOX_CSS})`;

export function isTwinCard(article: Element): boolean {
  return article.querySelectorAll(PHOTO_BOX).length > 1;
}

/** The style that lays every two-photo card out like a regular one, leaving out the photos after the first. */
export const WIDE_CSS = `${TWIN_CARD} { display: block !important; }
${TWIN_CARD} > ${BOX_CSS} ~ ${BOX_CSS} { display: none !important; }`;

/** Finn's own sizes for a regular card's photo, so a widened photo is sharp. */
export const WIDE_SIZES = '(min-width: 1300px) 625px, (min-width: 1025px) 645px, (min-width: 768px) 33vw, 100vw';
