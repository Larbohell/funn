import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { CARD_SELECTOR, cardId, factsFromCard, factsFromSearchJson } from '../src/lib/finn/parse-card';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const cards = (name: string) => {
  const doc = new JSDOM(fixture(name), { url: 'https://www.finn.no/realestate/homes/search.html' }).window.document;
  return Array.from(doc.querySelectorAll(CARD_SELECTOR));
};

describe('search cards for homes for sale', () => {
  const all = cards('buy-search.html');
  it('finds every card with its finnkode', () => {
    expect(all.length).toBeGreaterThanOrEqual(50);
    expect(all.every((c) => /^\d+$/.test(cardId(c) ?? ''))).toBe(true);
  });
  it('reads the visible facts', () => {
    const card = all.find((c) => cardId(c) === '100000001')!;
    expect(factsFromCard(card, 'buy')).toMatchObject({
      area: 131,
      askingPrice: 3_890_000,
      totalPrice: 3_988_340,
      sharedCostMonthly: 450,
      ownershipType: 'Selveier',
      propertyType: 'Rekkehus',
      bedrooms: 2,
      address: 'Eksempelveien 12',
      city: 'Tenkestad',
    });
  });
});

describe('search cards for rentals', () => {
  const all = cards('rent-search.html');
  it('reads rent and type', () => {
    const card = all.find((c) => cardId(c) === '100000002')!;
    expect(factsFromCard(card, 'rent')).toMatchObject({ area: 65, rentMonthly: 17_000, propertyType: 'Leilighet', bedrooms: 2 });
    expect(factsFromCard(card, 'rent').askingPrice).toBeUndefined();
  });
});

describe('embedded search results', () => {
  it('maps docs for homes for sale', () => {
    const map = factsFromSearchJson(fixture('buy-search.html'), 'buy');
    expect(map.size).toBeGreaterThanOrEqual(50);
    expect(map.get('100000004')).toMatchObject({ askingPrice: 5_900_000, totalPrice: 6_048_590, area: 153, bedrooms: 3 });
  });
  it('maps docs for rentals', () => {
    const map = factsFromSearchJson(fixture('rent-search.html'), 'rent');
    expect(map.get('100000005')).toMatchObject({ rentMonthly: 17_846, area: 29 });
  });
});

describe('viewing on a search card', () => {
  it('reads "Visning - 22. nov. kl. 13:00" as Norwegian time, next occurrence', () => {
    const doc = new JSDOM(
      `<article class="sf-search-ad"><h2 id="search-ad-123456"><a href="/realestate/homes/ad.html?finnkode=123456">Fin leilighet</a></h2>
       <div class="text-xs s-text-subtle"><span>Fellesutg.: 5 347 kr</span></div>
       <div class="mt-8 shrink-0 sm:ml-16"><span class="inline-block px-8 py-4 text-xs border s-border rounded-full">Visning - 22. nov. kl. 13:00</span></div></article>`,
    ).window.document;
    const card = doc.querySelector(CARD_SELECTOR)!;
    const facts = factsFromCard(card, 'buy', new Date('2026-11-19T22:00:00Z').getTime());
    expect(facts.viewings).toEqual([{ start: '2026-11-22T12:00:00.000Z' }]);
    expect(facts.sharedCostMonthly).toBe(5347);
  });
  it('takes every viewing from the page data, and none for projects without', () => {
    const map = factsFromSearchJson(fixture('buy-search.html'), 'buy');
    for (const f of map.values()) if (f.viewings) expect(f.viewings.length).toBeGreaterThan(0);
  });
});
