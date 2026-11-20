/**
 * Background re-checking of followed listings.
 *
 * Every hour an alarm wakes the background worker, which picks the few
 * listings that haven't been read from Finn for the longest time (and at
 * least RECHECK_AFTER ago), reads each listing page one at a time with a
 * pause in between, and merges what it finds. Price, fee and status moves
 * land in each listing's `changes` log via `recordFacts`.
 *
 * Struck-out listings are skipped: the user said they don't care. Listings
 * already sold or gone are checked rarely, in case they come back.
 */
import { fetchListingFacts } from './finn/fetch';
import { listingUrl } from './finn/url';
import type { TrackedListing } from './types';

export const RECHECK_AFTER = 12 * 60 * 60 * 1000;
export const GONE_RECHECK_AFTER = 7 * 24 * 60 * 60 * 1000;
export const PER_RUN = 6;
/** A forced check skips homes read more recently than this. */
export const FORCE_MIN_AGE = 15 * 60 * 1000;
export const ALARM = 'recheck';
export const ALARM_PERIOD_MIN = 60;

export function isDue(l: TrackedListing, now: number): boolean {
  if (l.rejected) return false;
  const gone = l.facts.status != null && l.facts.status !== 'active';
  const age = now - (l.checkedAt ?? 0);
  return age >= (gone ? GONE_RECHECK_AFTER : RECHECK_AFTER);
}

/** The stalest due listings first. */
export function pickDue(listings: Iterable<TrackedListing>, now: number, limit = PER_RUN): TrackedListing[] {
  return [...listings]
    .filter((l) => isDue(l, now))
    .sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0))
    .slice(0, limit);
}

export interface RecheckDeps {
  getListings: () => Promise<Map<string, TrackedListing>>;
  recordFacts: (id: string, facts: TrackedListing['facts'], complete: boolean) => Promise<unknown>;
  fetchFacts?: typeof fetchListingFacts;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface RecheckResult {
  checked: number;
  failed: number;
}

/** Runs one round. `force` checks the stalest listings even if they aren't due yet. */
export async function recheckRound(deps: RecheckDeps, opts: { force?: boolean; limit?: number } = {}): Promise<RecheckResult> {
  const now = (deps.now ?? Date.now)();
  const all = await deps.getListings();
  const limit = opts.limit ?? PER_RUN;
  // "Check now" reads the stalest homes even if they aren't due, but never one
  // read in the last few minutes, so pressing it again and again sends Finn
  // nothing new.
  const due = opts.force
    ? [...all.values()].filter((l) => !l.rejected && now - (l.checkedAt ?? 0) >= FORCE_MIN_AGE).sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0)).slice(0, limit)
    : pickDue(all.values(), now, limit);
  const fetchFacts = deps.fetchFacts ?? fetchListingFacts;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let checked = 0;
  let failed = 0;
  for (const [i, l] of due.entries()) {
    if (i > 0) await sleep(2000 + Math.random() * 3000);
    // Only ever a clean finn.no URL for this id, whatever is stored.
    const facts = await fetchFacts(listingUrl(l.id, l.url), l.id, l.kind);
    if (facts) {
      await deps.recordFacts(l.id, facts, true);
      checked++;
    } else {
      failed++;
    }
  }
  return { checked, failed };
}

/** Changes the user hasn't seen yet, newest first. */
export function unseenChanges(listings: Iterable<TrackedListing>, seenAt: number) {
  const out: { listing: TrackedListing; change: TrackedListing['changes'][number] }[] = [];
  for (const l of listings) {
    if (l.rejected) continue;
    for (const c of l.changes) if (c.at > seenAt) out.push({ listing: l, change: c });
  }
  return out.sort((a, b) => b.change.at - a.change.at);
}
