import type { ListingFacts, ListingKind } from '../types';
import { parseListing } from './parse-listing';

/**
 * Reads a listing's own page from Finn and returns its facts. Used when a
 * listing enters the book from a search card (cards show only a few facts),
 * and by the background re-check planned next. Returns undefined when the
 * page could not be read or did not look like a listing.
 */
export async function fetchListingFacts(url: string, id: string, kind: ListingKind): Promise<ListingFacts | undefined> {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    if (res.status === 404 || res.status === 410) return { status: 'inactive' };
    if (!res.ok) return undefined;
    const facts = parseListing(await res.text(), kind, undefined, id);
    if (facts.askingPrice == null && facts.rentMonthly == null && !facts.address && !facts.title) return undefined;
    return facts;
  } catch {
    return undefined;
  }
}
