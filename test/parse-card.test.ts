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
    const card = all.find((c) => cardId(c) === '481331672')!;
    expect(factsFromCard(card, 'buy')).toMatchObject({
      area: 131,
      askingPrice: 3_890_000,
      totalPrice: 3_988_340,
      sharedCostMonthly: 450,
      ownershipType: 'Selveier',
      propertyType: 'Rekkehus',
      bedrooms: 2,
      address: 'Nipefjellet 99',
      city: 'Kleppestø',
    });
  });
});

describe('search cards for rentals', () => {
  const all = cards('rent-search.html');
  it('reads rent and type', () => {
    const card = all.find((c) => cardId(c) === '481295841')!;
    expect(factsFromCard(card, 'rent')).toMatchObject({ area: 65, rentMonthly: 17_000, propertyType: 'Leilighet', bedrooms: 2 });
    expect(factsFromCard(card, 'rent').askingPrice).toBeUndefined();
  });
});

describe('embedded search results', () => {
  it('maps docs for homes for sale', () => {
    const map = factsFromSearchJson(fixture('buy-search.html'), 'buy');
    expect(map.size).toBeGreaterThanOrEqual(50);
    expect(map.get('474732444')).toMatchObject({ askingPrice: 5_900_000, totalPrice: 6_048_590, area: 153, bedrooms: 3 });
  });
  it('maps docs for rentals', () => {
    const map = factsFromSearchJson(fixture('rent-search.html'), 'rent');
    expect(map.get('481359027')).toMatchObject({ rentMonthly: 17_846, area: 29 });
  });
});
