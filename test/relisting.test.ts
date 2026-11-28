import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { confirmMatch, dismissMatch, fillIds, findRelisted, getConfirmed, getDismissed, moveIntoRelisted, needsIdLookup, normalizeAddress, relistEvidence, sameHome } from '../src/lib/relisting';
import { matrikkelKeys } from '../src/lib/finn/parse-listing';
import { getListing, getListings, newListing, putListing } from '../src/lib/store';
import { sanitizeListing } from '../src/lib/sanitize';
import type { ListingFacts, TrackedListing } from '../src/lib/types';

const DAY = 24 * 3600 * 1000;
const NOW = 400 * DAY;

const flat: ListingFacts = {
  address: 'Prøveveien 12 B',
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
  matrikkel: ['0301-99/120;s=14'],
  caseNumber: '1-0123/26',
  broker: 'Megler AS',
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
    expect(normalizeAddress('Prøvevn. 12 b')).toBe(normalizeAddress('Prøveveien 12B'));
    expect(normalizeAddress('Tøyengt. 5, H0301')).toBe(normalizeAddress('Tøyengata 5'));
    expect(normalizeAddress('Prøveveien')).toBeUndefined();
  });

  it('matches a relisting with a remeasured area and no floor', () => {
    expect(sameHome(relisted({ area: 55, floor: undefined }).facts, flat)).toBe(true);
  });

  it('keeps flats in one building apart', () => {
    expect(sameHome(relisted({ floor: 4 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ area: 61 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ bedrooms: 2 }).facts, flat)).toBe(false);
    expect(sameHome(relisted({ address: 'Prøveveien 12 B, H0401' }).facts, { ...flat, address: 'Prøveveien 12 B, H0301' })).toBe(false);
    expect(sameHome(relisted({ address: 'Prøveveien 14' }).facts, flat)).toBe(false);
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

describe('hard evidence', () => {
  const coop: ListingFacts = { ...flat, ownershipType: 'Andel', matrikkel: ['0301-99/120'], address: 'Prøveveien 12 B, H0301', caseNumber: undefined };

  it('the same seksjon is the same home, even when the address or area is written differently', () => {
    expect(relistEvidence(relisted({ address: 'Prøvevn. 12', area: 60, floor: undefined }).facts, flat)).toBe('same');
  });

  it('different matrikkel numbers are different homes, however alike they look', () => {
    expect(relistEvidence(relisted({ matrikkel: ['0301-99/120;s=15'] }).facts, flat)).toBe('different');
    expect(sameHome(relisted({ matrikkel: ['0301-99/120;s=15'] }).facts, flat)).toBe(true); // the address rules alone would have said yes
  });

  it('a borettslag shares one gnr/bnr, so the flat number must agree too', () => {
    expect(relistEvidence({ ...coop, askingPrice: 4_500_000 }, coop)).toBe('same');
    expect(relistEvidence({ ...coop, address: 'Prøveveien 12 B, H0401' }, coop)).toBe('different');
    expect(relistEvidence({ ...coop, address: 'Prøveveien 12 B' }, coop)).toBe('unknown');
    expect(relistEvidence({ ...coop, floor: 4 }, coop)).toBe('unknown');
  });

  it('a freehold house without seksjon matches on gnr/bnr unless something tells them apart', () => {
    const house: ListingFacts = { address: 'Granveien 3', ownershipType: 'Selveier', propertyType: 'Enebolig', area: 140, matrikkel: ['4627-14/375'] };
    expect(relistEvidence({ ...house, area: 147 }, house)).toBe('same');
    expect(relistEvidence({ ...house, area: 170 }, house)).toBe('unknown');
    expect(relistEvidence({ ...house, matrikkel: ['4627-14/375;s=2'] }, house)).toBe('unknown');
  });

  it('a borettslag flat with its andelsnummer is told apart by it', () => {
    const a: ListingFacts = { ...flat, address: 'Langbølgen 58', ownershipType: 'Andel', caseNumber: undefined, matrikkel: matrikkelKeys([{ municipalityNumber: 301, landNumber: 159, titleNumber: 232, partOwnershipNumber: 23 }]) };
    expect(a.matrikkel).toEqual(['0301-159/232;a=23']);
    expect(relistEvidence({ ...a, address: 'Langbølgen 58 H0302' }, a)).toBe('same');
    // Measured live: the address rules matched these two flats; the andelsnummer keeps them apart.
    expect(relistEvidence({ ...a, matrikkel: ['0301-159/232;a=21'] }, a)).toBe('different');
    expect(sameHome({ ...a, matrikkel: ['0301-159/232;a=21'] }, a)).toBe(true);
  });

  it('a flat whose listing leaves out the seksjon needs its flat number', () => {
    const f: ListingFacts = { address: 'Østgaards gate 44', ownershipType: 'Selveier', propertyType: 'Leilighet', area: 50, rooms: 2, matrikkel: ['0301-225/407'] };
    expect(relistEvidence({ ...f }, f)).toBe('unknown');
    expect(relistEvidence({ ...f, address: 'Østgaards gate 44, H0201' }, { ...f, address: 'Østgaards gate 44 H0201' })).toBe('same');
  });

  it('without a seksjon, the flat-number and house rules also need the same street address', () => {
    // One borettslag over several entrances: the same H0201 in 12 A and 12 B are two flats.
    const a: ListingFacts = { address: 'Prøveveien 12 A, H0201', ownershipType: 'Andel', propertyType: 'Leilighet', area: 60, matrikkel: ['0301-99/120'] };
    expect(relistEvidence({ ...a, address: 'Prøveveien 12 B, H0201' }, a)).toBe('unknown');
    expect(relistEvidence({ ...a }, a)).toBe('same');
    // Two detached houses on one undivided plot.
    const h: ListingFacts = { address: 'Granveien 5 A', propertyType: 'Enebolig', area: 140, matrikkel: ['4627-14/375'] };
    expect(relistEvidence({ ...h, address: 'Granveien 5 B' }, h)).toBe('unknown');
  });

  it('a new-build unit\'s apartment number counts as its own ID', () => {
    const u: ListingFacts = { address: 'Martin Strandlis vei 10', propertyType: 'Leilighet', area: 70, matrikkel: ['0301-93/450;apartmentNum=1024'] };
    expect(relistEvidence({ ...u, area: 71 }, u)).toBe('same');
    expect(relistEvidence({ ...u, matrikkel: ['0301-93/450;apartmentNum=1025'] }, u)).toBe('different');
  });

  it('the broker\'s case number counts with the same broker and address', () => {
    const noIds = (f: ListingFacts) => ({ ...f, matrikkel: undefined });
    expect(relistEvidence(noIds(relisted().facts), noIds(flat))).toBe('same');
    expect(relistEvidence(noIds(relisted({ broker: 'Annen Megling' }).facts), noIds(flat))).toBe('unknown');
    expect(relistEvidence(noIds(relisted({ address: 'Prøveveien 14' }).facts), noIds(flat))).toBe('unknown');
  });

  it('the address alone is never enough', () => {
    const bare = (f: ListingFacts) => ({ ...f, matrikkel: undefined, caseNumber: undefined });
    expect(sameHome(bare(relisted().facts), bare(flat))).toBe(true);
    expect(relistEvidence(bare(relisted().facts), bare(flat))).toBe('unknown');
  });

  it('reads matrikkel keys from Finn\'s cadastres', () => {
    expect(matrikkelKeys([{ landNumber: 14, titleNumber: 375, sectionNumber: 49, municipalityNumber: 4627 }])).toEqual(['4627-14/375;s=49']);
    expect(matrikkelKeys([{ landNumber: 28, titleNumber: 91, municipalityNumber: 301 }])).toEqual(['0301-28/91']);
    expect(matrikkelKeys([{ landNumber: 28, municipalityNumber: 301 }])).toBeUndefined();
    expect(matrikkelKeys([])).toBeUndefined();
  });

  it('keeps the IDs through a backup round trip, and drops junk', () => {
    const l = old();
    expect(sanitizeListing(JSON.parse(JSON.stringify(l)))?.facts.matrikkel).toEqual(['0301-99/120;s=14']);
    expect(sanitizeListing({ ...l, facts: { ...l.facts, matrikkel: ['<script>', 3], caseNumber: 'a b <c>' } })?.facts).not.toHaveProperty('matrikkel');
  });
});

describe('finding the earlier listing in the book', () => {
  it('finds a home followed under a lower finnkode', () => {
    expect(findRelisted(relisted(), [old()], [])?.id).toBe('400111222');
  });

  it('ignores newer finnkodes, other kinds and dismissed pairs', () => {
    expect(findRelisted({ ...relisted(), id: '300000000' }, [old()], [])).toBeUndefined();
    expect(findRelisted({ ...relisted(), kind: 'rent' }, [old()], [])).toBeUndefined();
    expect(findRelisted(relisted(), [old()], ['400111222'])).toBeUndefined();
  });

  it('a sibling flat still for sale is told apart by its seksjon, and a confirmed relisting needs no status guess', () => {
    const sibling = old({ checkedAt: NOW - DAY }, { status: 'active', matrikkel: ['0301-99/120;s=15'] });
    expect(findRelisted(relisted(), [sibling], [])).toBeUndefined();
    expect(findRelisted(relisted(), [old({ checkedAt: NOW - DAY }, { status: 'active' })], [])?.id).toBe('400111222');
  });

  it('takes the latest of several earlier listings', () => {
    const older = old({ id: '300111222' });
    expect(findRelisted(relisted(), [older, old()], [])?.id).toBe('400111222');
  });

  it('asks for the IDs of an earlier home saved without them, and only then', () => {
    const legacy = old({}, { matrikkel: undefined, caseNumber: undefined });
    expect(findRelisted(relisted(), [legacy], [])).toBeUndefined();
    expect(needsIdLookup(relisted(), [legacy]).map((l) => l.id)).toEqual(['400111222']);
    expect(needsIdLookup(relisted(), [old()])).toEqual([]);
    expect(needsIdLookup(relisted({ address: 'Prøveveien 14' }), [legacy])).toEqual([]);
    expect(needsIdLookup({ ...relisted(), facts: { ...relisted().facts, matrikkel: undefined, caseNumber: undefined } }, [legacy])).toEqual([]);
  });
});

describe('reading IDs once, and remembering matches', () => {
  beforeEach(() => fakeBrowser.reset());

  it('stores the IDs it reads on the earlier home, and reads a page at most once a week', async () => {
    const legacy = old({}, { matrikkel: undefined, caseNumber: undefined });
    await putListing(legacy);
    let reads = 0;
    const read = async () => (reads++, { matrikkel: ['0301-99/120;s=14'], caseNumber: '1-0123/26', askingPrice: 1 });
    await fillIds(legacy, read);
    await fillIds(legacy, read);
    expect(reads).toBe(1);
    const l = (await getListing('400111222'))!;
    expect(l.facts.matrikkel).toEqual(['0301-99/120;s=14']);
    expect(l.facts.askingPrice).toBe(4_990_000); // nothing else changes
    expect(findRelisted(relisted(), [l], [])?.id).toBe('400111222');
  });

  it('a read cut short (the user left the page) is tried again on the next visit', async () => {
    const legacy = old({}, { matrikkel: undefined, caseNumber: undefined });
    await putListing(legacy);
    await expect(fillIds(legacy, async () => { throw new Error('page closed'); })).rejects.toThrow();
    let reads = 0;
    await fillIds(legacy, async () => (reads++, { matrikkel: ['0301-99/120;s=14'] }));
    expect(reads).toBe(1);
    expect((await getListing('400111222'))!.facts.matrikkel).toEqual(['0301-99/120;s=14']);
  });

  it('reads each page once even when asked twice at the same time', async () => {
    const legacy = old({}, { matrikkel: undefined, caseNumber: undefined });
    await putListing(legacy);
    let reads = 0;
    const read = async () => (reads++, await new Promise((r) => setTimeout(r, 10)), { caseNumber: '1-0123/26' });
    await Promise.all([fillIds(legacy, read), fillIds(legacy, read)]);
    expect(reads).toBe(1);
  });

  it('remembers confirmed matches for search cards', async () => {
    await confirmMatch('450999888', '400111222');
    expect(await getConfirmed()).toEqual({ '450999888': '400111222' });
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
