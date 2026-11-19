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
  lettings: 'rent',
  lettingsexternal: 'rent',
};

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

export function listingUrl(id: string, kind: ListingKind): string {
  const section = kind === 'rent' ? 'lettings' : 'homes';
  return `https://www.finn.no/realestate/${section}/ad.html?finnkode=${id}`;
}
