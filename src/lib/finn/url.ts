import type { ListingKind } from '../types';

export type FinnPage =
  | { type: 'listing'; id: string; kind: ListingKind }
  | { type: 'search'; kind: ListingKind }
  | { type: 'other' };

/** Real estate sections we support, and whether they are for buying or renting. */
const SECTIONS: Record<string, ListingKind> = {
  homes: 'buy',
  leisuresale: 'buy',
  newbuildings: 'buy',
  project: 'buy',
  projectsingle: 'buy',
  projectleisure: 'buy',
  planned: 'buy',
  lettings: 'rent',
  lettingsexternal: 'rent',
};

/**
 * Listing page URLs (as content script match patterns) for the sections
 * Boligbok shows a panel on. Other sections (plots, businesssale, abroad …)
 * get no panel, so they must get no reserved room either.
 */
export const PANEL_LISTING_MATCHES: string[] = Object.keys(SECTIONS).flatMap((s) => [
  `https://www.finn.no/realestate/${s}/ad.html*`,
  `https://www.finn.no/realestate/${s}/ad/*`,
]);

function sectionOf(pathname: string): ListingKind | undefined {
  const m = pathname.match(/^\/realestate\/([a-z]+)/i);
  return m ? SECTIONS[m[1].toLowerCase()] : undefined;
}

/** Finn's listing id ("finnkode") from a listing URL, in any of its shapes. */
export function finnkodeFromUrl(href: string): string | undefined {
  let url: URL;
  try {
    url = new URL(href, 'https://www.finn.no');
  } catch {
    return undefined;
  }
  const q = url.searchParams.get('finnkode');
  if (q && /^\d{5,}$/.test(q)) return q;
  // /realestate/homes/ad/123456789 or /123456789
  const m = url.pathname.match(/\/(?:ad\/)?(\d{6,})\/?$/);
  return m ? m[1] : undefined;
}

export function classifyUrl(href: string): FinnPage {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { type: 'other' };
  }
  if (!/(^|\.)finn\.no$/.test(url.hostname)) return { type: 'other' };
  const kind = sectionOf(url.pathname);
  if (!kind) return { type: 'other' };
  if (/\/search(\.html)?\/?$/.test(url.pathname)) return { type: 'search', kind };
  const id = finnkodeFromUrl(href);
  if (id && /\/ad(\.html|\/)/.test(url.pathname)) return { type: 'listing', id, kind };
  return { type: 'other' };
}

export function kindFromUrl(href: string): ListingKind | undefined {
  try {
    return sectionOf(new URL(href, 'https://www.finn.no').pathname);
  } catch {
    return undefined;
  }
}

/**
 * Finn's URL for a listing. The section matters: a project or Qasa listing
 * under the wrong section is a 404. Pass the URL the listing was seen at
 * (page or card link) and we keep its section; otherwise we use Finn's
 * short form, which redirects to the right place.
 */
export function listingUrl(id: string, seenAt?: string): string {
  return (seenAt && canonicalListingUrl(seenAt, id)) || `https://www.finn.no/${id}`;
}

/** A clean https://www.finn.no/realestate/<section>/ad.html?finnkode=<id>, or undefined. */
export function canonicalListingUrl(href: string, id: string): string | undefined {
  let url: URL;
  try {
    url = new URL(href, 'https://www.finn.no');
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'www.finn.no') return undefined;
  const m = url.pathname.match(/^\/realestate\/([a-z]+)\//i);
  if (!m || !SECTIONS[m[1].toLowerCase()] || finnkodeFromUrl(href) !== id) return undefined;
  return `https://www.finn.no/realestate/${m[1].toLowerCase()}/ad.html?finnkode=${id}`;
}
