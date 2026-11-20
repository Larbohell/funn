import { mergeViewings } from './viewings';
import { TRACKED_FIELDS, type ChangeEvent, type ListingFacts, type TrackedListing } from './types';

/** Keep the change log bounded; old price moves matter less than new ones. */
export const MAX_CHANGES = 100;

/** Differences in tracked fields between what we knew and what Finn says now. */
export function diffFacts(prev: ListingFacts, next: ListingFacts, at: number): ChangeEvent[] {
  const events: ChangeEvent[] = [];
  for (const field of TRACKED_FIELDS) {
    const a = prev[field];
    const b = next[field];
    // Missing data on one side is not a change: card text often lacks fields.
    if (a == null || b == null || a === b) continue;
    events.push({ at, field, from: a, to: b });
  }
  return events;
}

/**
 * Merges freshly read facts into a tracked listing. `complete` is true when
 * the facts come from the full listing page (and so may also clear fields).
 */
export function mergeFacts(
  listing: TrackedListing,
  facts: ListingFacts,
  at: number,
  complete: boolean,
): TrackedListing {
  const changes = diffFacts(listing.facts, facts, at);
  const merged: ListingFacts = complete ? { ...listing.facts, ...facts } : { ...listing.facts };
  if (!complete) {
    for (const [k, v] of Object.entries(facts)) {
      if (v != null) (merged as Record<string, unknown>)[k] = v;
    }
  }
  // A card may show only the first viewing: only the full page can drop one.
  const viewings = mergeViewings(facts.viewings, listing.facts.viewings, !complete);
  if (viewings) merged.viewings = viewings;
  return {
    ...listing,
    facts: merged,
    checkedAt: complete ? at : listing.checkedAt,
    updatedAt: changes.length ? at : listing.updatedAt,
    changes: [...listing.changes, ...changes].slice(-MAX_CHANGES),
  };
}

/** Net change in the main price since the user started following it. */
export function priceTrend(listing: TrackedListing): { field: 'askingPrice' | 'rentMonthly'; from: number; to: number; since: number } | undefined {
  const field = listing.kind === 'rent' ? 'rentMonthly' : 'askingPrice';
  const events = listing.changes.filter((c) => c.field === field);
  if (!events.length) return undefined;
  const from = events[0].from as number;
  const to = events[events.length - 1].to as number;
  if (from === to) return undefined;
  return { field, from, to, since: events[0].at };
}
