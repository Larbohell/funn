import type { ListingFacts, ListingKind } from '../types';
import { parseListingPage, type ListingPage } from './parse-listing';

/**
 * Reads a listing's own page from Finn and returns its facts. Used when a
 * listing enters the book from a search card (cards show only a few facts),
 * and by the background re-check planned next. Returns undefined when the
 * page could not be read or did not look like a listing.
 */
export async function fetchListingFacts(url: string, id: string, kind: ListingKind): Promise<ListingFacts | undefined> {
  return (await fetchListingPage(url, id, kind))?.facts;
}

/** Like fetchListingFacts, plus the photo gallery for the listing page. */
export async function fetchListingPage(url: string, id: string, kind: ListingKind, opts: { dom?: boolean; signal?: AbortSignal } = {}): Promise<ListingPage | undefined> {
  if (!isFinnUrl(url)) return undefined;
  try {
    const res = await fetch(url, {
      credentials: 'omit',
      redirect: 'follow',
      signal: withTimeout(opts.signal),
    });
    // Finn redirects short URLs to the right section; anywhere else is not Finn.
    if (res.url && !isFinnUrl(res.url)) return undefined;
    if (res.status === 404 || res.status === 410) return { facts: { status: 'inactive' }, gallery: { photos: [], floorPlans: [] } };
    if (!res.ok) return undefined;
    if (!/text\/html/i.test(res.headers.get('content-type') ?? 'text/html')) return undefined;
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return undefined;
    const html = await res.text();
    if (html.length > MAX_BYTES) return undefined;
    const page = parseListingPage(html, kind, undefined, id, opts.dom ?? true);
    const { facts } = page;
    if (facts.askingPrice == null && facts.rentMonthly == null && !facts.address && !facts.title) return undefined;
    return page;
  } catch {
    return undefined;
  }
}

/** The caller's signal (if any) plus our own time limit. */
function withTimeout(signal: AbortSignal | undefined): AbortSignal {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

/** Listing pages are around half a megabyte; anything far bigger is not one. */
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

/** True only for https://www.finn.no URLs. */
export function isFinnUrl(href: string): boolean {
  try {
    const u = new URL(href);
    return u.protocol === 'https:' && u.hostname === 'www.finn.no' && !u.port && !u.username && !u.password;
  } catch {
    return false;
  }
}
