/**
 * Listing pages read in this tab, shared by the quick look (Peek.tsx) and the
 * photo arrows on search cards (CardPhotos.tsx), so a home read for one is
 * never read again for the other. Reads go one at a time.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ListingPage } from '../lib/finn/parse-listing';

/** finnkode -> the page, or null when it could not be read. */
export const pages = new Map<string, ListingPage | null>();
/** Kept to the most recent homes, so a long evening of browsing doesn't pile up memory. */
const MAX_PAGES = 100;

const listeners = new Set<(id: string) => void>();

export function remember(id: string, page: ListingPage | null) {
  pages.delete(id);
  pages.set(id, page);
  if (pages.size > MAX_PAGES) pages.delete(pages.keys().next().value!);
  for (const l of listeners) l(id);
}

/**
 * The page read for this home in this tab, if any. The search card uses it
 * so that, once the quick look (or the photo arrows) has read the listing,
 * the card counts with exactly the same facts as the panel beside it.
 */
export function usePage(id: string): ListingPage | null | undefined {
  const [page, setPage] = useState(() => pages.get(id));
  useEffect(() => {
    setPage(pages.get(id));
    const on = (changed: string) => changed === id && setPage(pages.get(id));
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [id]);
  return page;
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs `job` after every read queued before it. */
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}
