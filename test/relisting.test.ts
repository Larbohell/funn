import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { dismissMatch, findRelisted, getDismissed, moveIntoRelisted, normalizeAddress, sameHome } from '../src/lib/relisting';
import { getListing, getListings, newListing, putListing } from '../src/lib/store';
import { sanitizeListing } from '../src/lib/sanitize';
import type { ListingFacts, TrackedListing } from '../src/lib/types';

const DAY = 24 * 3600 * 1000;
const NOW = 400 * DAY;

const flat: ListingFacts = {
  address: 'Sognsveien 12 B',
  postalCode: '0855',
  city: 'Oslo',
  area: 54,
  rooms: 2,
  bedrooms: 1,
  floor: 3,
  propertyType: 'Leilighet',
  lat: 59.9431,
  lng: 10.7302,
  askingPrice: 4_990_000,
  status: 'inactive',
};

const old = (patch: Partial<TrackedListing> = {}, facts: ListingFacts = {}): TrackedListing => ({
  ...newListing({ id: '400111222', kind: 'buy', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=400111222', facts: { ...flat, ...facts } }, NOW - 60 * DAY),
  note: 'Bråkete gate, men flott lys.',
  tags: ['maybe'],
  checkedAt: NOW - 10 * DAY,
  ...patch,
});

const relisted = (facts: ListingFacts = {}) => ({ id: '450999888', kind: 'buy' as const, facts: { ...flat, askingPrice: 4_750_000, status: 'active' as const, ...facts } });

describe('telling the same home from its neighbours', () => {
  it('evens out how brokers spell an address', () => {
    expect(normalizeAddress('Sognsvn. 12 b')).toBe(normalizeAddress('Sognsveien 12B'));
    expect(normalizeAddress('Tøyengt. 5, H0301')).toBe(normalizeAddress('Tøyengata 5'));
    expect(normalizeAddress('Sognsveien')).toBeUndefined();
  });

  it('matches a relisting with a remeasured area and no floor', () => {
    expect(sameHome(relisted({ area: 55, floor: undefined }).facts, flat)).toBe(true);
  });

  it('keeps flats in one building apart', () => {
    expect(sameHome(relisted({ floor: 4 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ area: 61 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ bedrooms: 2 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ address: 'Sognsveien 12 B, H0401' }).facts, { ...flat, address: 'Sognsveien 12 B, H0301' })).toBe(false);
    expect(sameHome(relisted({ address: 'Sognsveien 14' }).facts, flat)).toBe(false);
  });

  it('needs the same postal code, or pins close together when a card has none', () => {
    expect(sameHome(relisted({ postalCode: '0860' }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ postalCode: undefined }).facts, flat)).toBe(true);
    expect(sameHome(relisted({ postalCode: undefined, lat: 59.95 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ postalCode: undefined, lat: undefined, lng: undefined }).facts, flat)).toBe(false);
  });

  it('never matches without an area on both sides', () => {
    expect(sameHome(relisted({ area: undefined }).facts, flat)).toBe(false);
  });
});

describe('finding the earlier listing in the book', () => {
  it('finds a home followed under a lower finnkode', () => {
    expect(findRelisted(relisted(), [old()], [], NOW)?.id).toBe('400111222');
  });

  it('ignores newer finnkodes, other kinds, dismissed pairs and homes still for sale', () => {
    expect(findRelisted({ ...relisted(), id: '300000000' }, [old()], [], NOW)).toBeUndefined();
    expect(findRelisted({ ...relisted(), kind: 'rent' }, [old()], [], NOW)).toBeUndefined();
    expect(findRelisted(relisted(), [old()], ['400111222'], NOW)).toBeUndefined();
    const sibling = old({ checkedAt: NOW - DAY }, { status: 'active' });
    expect(findRelisted(relisted(), [sibling], [], NOW)).toBeUndefined();
    // "Active" from weeks ago is stale: the earlier listing may well be gone.
    expect(findRelisted(relisted(), [old({ checkedAt: NOW - 20 * DAY }, { status: 'active' })], [], NOW)?.id).toBe('400111222');
  });

  it('takes the latest of several earlier listings', () => {
    const older = old({ id: '300111222' });
    expect(findRelisted(relisted(), [older, old()], [], NOW)?.id).toBe('400111222');
  });
});

describe('moving notes and history to the new listing', () => {
  beforeEach(() => fakeBrowser.reset());
  const ctx = { id: '450999888', kind: 'buy' as const, url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=450999888', facts: relisted().facts };

  it('carries the note, tags, cost numbers and history, and records the price across the relisting', async () => {
    const prev = old({
      rejected: { at: NOW - 50 * DAY, reason: 'Støy' },
      overrides: { price: 5_100_000, sharedCostMonthly: 1500 },
      changes: [{ at: NOW - 55 * DAY, field: 'askingPrice', from: 5_290_000, to: 4_990_000 }],
    });
    await putListing(prev);
    await moveIntoRelisted(ctx, prev.id, NOW);

    const all = await getListings();
    expect([...all.keys()]).toEqual(['450999888']);
    const l = (await getListing('450999888'))!;
    expect(l.note).toBe('Bråkete gate, men flott lys.');
    expect(l.tags).toEqual(['maybe']);
    expect(l.overrides).toEqual({ sharedCostMonthly: 1500 }); // the old bid doesn't carry over
    expect(l.addedAt).toBe(prev.addedAt);
    expect(l.changes.map((c) => [c.from, c.to])).toEqual([
      [5_290_000, 4_990_000],
      [4_990_000, 4_750_000],
    ]);
    // The earlier decision is on record, not applied again on its own.
    expect(l.rejected).toBeUndefined();
    expect(l.previous).toEqual([{ id: '400111222', addedAt: prev.addedAt, price: 4_990_000, status: 'inactive', rejected: prev.rejected }]);
    expect(l.checkedAt).toBeUndefined();
    // And it survives a backup round trip.
    expect(sanitizeListing(JSON.parse(JSON.stringify(l)))?.previous).toEqual(l.previous);
  });

  it('puts notes from both listings together, the earlier first', async () => {
    await putListing(old());
    await putListing({ ...newListing(ctx, NOW), note: 'Visning lørdag.', tags: ['strong'] });
    await moveIntoRelisted(ctx, '400111222', NOW);
    const l = (await getListing('450999888'))!;
    expect(l.note).toBe('Bråkete gate, men flott lys.\n\nVisning lørdag.');
    expect(l.tags).toEqual(['maybe', 'strong']);
  });

  it('undoes cleanly', async () => {
    const prev = old();
    await putListing(prev);
    const undo = await moveIntoRelisted(ctx, prev.id, NOW);
    await undo();
    const all = await getListings();
    expect([...all.keys()]).toEqual(['400111222']);
    expect(all.get('400111222')).toEqual(prev);
  });

  it('remembers "not the same home"', async () => {
    await dismissMatch('450999888', '400111222');
    expect((await getDismissed())['450999888']).toEqual(['400111222']);
  });
});
