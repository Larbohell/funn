/**
 * Listing pages read in this tab, shared by the quick look (Peek.tsx) and the
 * photo arrows on search cards (CardPhotos.tsx), so a home read for one is
 * never read again for the other. Reads go one at a time.
 */
import type { ListingPage } from '../lib/finn/parse-listing';

/** finnkode -> the page, or null when it could not be read. */
export const pages = new Map<string, ListingPage | null>();
/** Kept to the most recent homes, so a long evening of browsing doesn't pile up memory. */
const MAX_PAGES = 100;

export function remember(id: string, page: ListingPage | null) {
  pages.delete(id);
  pages.set(id, page);
  if (pages.size > MAX_PAGES) pages.delete(pages.keys().next().value!);
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs `job` after every read queued before it. */
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}
