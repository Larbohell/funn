import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { factsFromDom, hasEmbeddedData, parseListing, parseListingPage } from '../src/lib/finn/parse-listing';
import { extractLoaderData } from '../src/lib/finn/stream';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('turbo-stream decoding', () => {
  it('finds the listing route data', () => {
    const ld = extractLoaderData(fixture('buy-ad.html'))!;
    expect(Object.keys(ld)).toContain('routes/realestate/item/homes-ad');
  });
});

describe('parseListing on a home for sale', () => {
  const html = fixture('buy-ad.html');
  const facts = parseListing(html, 'buy', undefined, '100000001');

  it('reads prices and costs', () => {
    expect(facts.askingPrice).toBe(3_890_000);
    expect(facts.totalPrice).toBe(3_988_340);
    expect(facts.salesCosts).toBe(98_340);
    expect(facts.sharedCostMonthly).toBe(450);
    expect(facts.sharedAssets).toBe(2_804);
    expect(facts.municipalFeesYearly).toBe(20_127);
    expect(facts.estateTaxYearly).toBe(4_828);
    // Its shared costs (snow clearing, upkeep, management) pay neither.
    expect(facts.municipalInShared).toBe(false);
    expect(facts.estateTaxInShared).toBe(false);
  });

  it('reads the home itself', () => {
    expect(facts).toMatchObject({
      address: 'Eksempelveien 12',
      postalCode: '1234',
      city: 'Tenkestad',
      localArea: 'Prøvelia',
      propertyType: 'Rekkehus',
      ownershipType: 'Selveier',
      rooms: 3,
      bedrooms: 2,
      area: 131,
      constructionYear: 2001,
      energyLabel: 'D',
      status: 'active',
    });
    expect(facts.lat).toBeCloseTo(59.9123, 3);
    expect(facts.lng).toBeCloseTo(10.7456, 3);
    expect(facts.imageUrl).toMatch(/^https:\/\/images\.finncdn\.no\//);
  });

  it('reads viewings as UTC timestamps', () => {
    expect(facts.viewings?.[0]).toEqual({ start: '2026-11-25T16:00:00Z', end: '2026-11-25T17:00:00Z' });
  });

  it('ignores embedded data that belongs to another listing', () => {
    expect(hasEmbeddedData(html, '100000001')).toBe(true);
    expect(hasEmbeddedData(html, '123456789')).toBe(false);
    const other = parseListing(html, 'buy', undefined, '123456789');
    expect(other.lat).toBeUndefined();
  });
});

describe('parseListing on a rental', () => {
  const facts = parseListing(fixture('rent-ad.html'), 'rent', undefined, '100000002');
  it('reads rent, deposit and terms', () => {
    expect(facts).toMatchObject({
      rentMonthly: 10_000,
      deposit: 30_000,
      area: 60,
      bedrooms: 2,
      propertyType: 'Hybel',
      availableFrom: '2027-01-01',
      furnishing: 'Delvis møblert',
      petsAllowed: true,
      city: 'Utleiestad',
      status: 'active',
    });
    expect(facts.askingPrice).toBeUndefined();
  });
});

describe('parseListing on a sold home', () => {
  it('marks it as sold', () => {
    expect(parseListing(fixture('sold-ad.html'), 'buy').status).toBe('sold');
  });
});

describe('factsFromDom fallback', () => {
  it('reads the visible label/value pairs', () => {
    const doc = new JSDOM(fixture('buy-ad.html')).window.document;
    const facts = factsFromDom(doc);
    expect(facts).toMatchObject({
      askingPrice: 3_890_000,
      totalPrice: 3_988_340,
      sharedCostMonthly: 450,
      bedrooms: 2,
      area: 131,
      address: 'Eksempelveien 12',
      postalCode: '1234',
      city: 'Tenkestad',
      municipalFeesYearly: 20_127,
    });
  });
  it('reads a sold badge', () => {
    const doc = new JSDOM(fixture('sold-ad.html')).window.document;
    expect(factsFromDom(doc).status).toBe('sold');
  });
});

describe('the register numbers a listing shows (for the samboeravtale)', () => {
  it('reads gnr/bnr/snr and the four-digit municipality number', () => {
    const page = parseListingPage(fixture('buy-ad.html'), 'buy', undefined, '100000001', false);
    expect(page.register).toEqual({ gnr: '12', bnr: '345', snr: '6', kommune: '0301' });
    expect(parseListingPage(fixture('sold-ad.html'), 'buy', undefined, undefined, false).register).toEqual({ gnr: '7', bnr: '89', kommune: '1508' });
  });
});
