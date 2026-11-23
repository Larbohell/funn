import type { ListingKind, Settings } from './types';

/** Buying or renting, as the dashboard shows it. Until the user has said, buying. */
export const aimKind = (s: Pick<Settings, 'aim'>): ListingKind => (s.aim === 'rent' ? 'rent' : 'buy');

/** How many saved homes are for sale and for rent. */
export function countKinds(homes: Iterable<{ kind: ListingKind }>): Record<ListingKind, number> {
  const c = { buy: 0, rent: 0 };
  for (const l of homes) c[l.kind]++;
  return c;
}

/**
 * What the saved homes say about the hunt: all of them for sale means
 * buying, all for rent means renting. Mixed or none says nothing.
 */
export function guessAim(c: Record<ListingKind, number>): ListingKind | undefined {
  if (c.buy > 0 && c.rent === 0) return 'buy';
  if (c.rent > 0 && c.buy === 0) return 'rent';
  return undefined;
}

export const otherKind = (k: ListingKind): ListingKind => (k === 'buy' ? 'rent' : 'buy');
