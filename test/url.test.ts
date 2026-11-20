import { describe, expect, it } from 'vitest';
import { classifyUrl, finnkodeFromUrl } from '../src/lib/finn/url';

describe('classifyUrl', () => {
  it.each([
    ['https://www.finn.no/realestate/homes/ad.html?finnkode=481331672', { type: 'listing', id: '481331672', kind: 'buy' }],
    ['https://www.finn.no/realestate/lettings/ad.html?finnkode=481113273', { type: 'listing', id: '481113273', kind: 'rent' }],
    ['https://www.finn.no/realestate/lettingsexternal/ad.html?finnkode=481359027', { type: 'listing', id: '481359027', kind: 'rent' }],
    ['https://www.finn.no/realestate/project/ad.html?finnkode=456200378', { type: 'listing', id: '456200378', kind: 'buy' }],
    ['https://www.finn.no/realestate/planned/ad.html?finnkode=477302351', { type: 'listing', id: '477302351', kind: 'buy' }],
    ['https://www.finn.no/realestate/projectleisure/ad.html?finnkode=466673189', { type: 'listing', id: '466673189', kind: 'buy' }],
    ['https://www.finn.no/realestate/leisuresale/ad.html?finnkode=405194875', { type: 'listing', id: '405194875', kind: 'buy' }],
    ['https://www.finn.no/realestate/homes/search.html?location=0.20061', { type: 'search', kind: 'buy' }],
    ['https://www.finn.no/realestate/lettings/search.html', { type: 'search', kind: 'rent' }],
    ['https://www.finn.no/bap/forsale/search.html', { type: 'other' }],
    ['https://example.com/realestate/homes/search.html', { type: 'other' }],
  ])('%s', (url, expected) => {
    expect(classifyUrl(url)).toEqual(expected);
  });
  it('reads finnkode from new style paths', () => {
    expect(finnkodeFromUrl('/realestate/homes/ad/481331672')).toBe('481331672');
  });
});

import { canonicalListingUrl, listingUrl } from '../src/lib/finn/url';
describe('listing URLs', () => {
  it('keeps the section a listing was seen in', () => {
    expect(listingUrl('456200378', 'https://www.finn.no/realestate/project/ad.html?finnkode=456200378&ref=x')).toBe(
      'https://www.finn.no/realestate/project/ad.html?finnkode=456200378',
    );
  });
  it('falls back to the short form for anything odd', () => {
    expect(listingUrl('1234567')).toBe('https://www.finn.no/1234567');
    expect(canonicalListingUrl('javascript:alert(1)', '1234567')).toBeUndefined();
    expect(canonicalListingUrl('https://evil.example/realestate/homes/ad.html?finnkode=1234567', '1234567')).toBeUndefined();
    expect(canonicalListingUrl('https://www.finn.no/realestate/homes/ad.html?finnkode=7654321', '1234567')).toBeUndefined();
  });
});

import { linkedListingId } from '../src/content/everywhere';
describe('links to listings anywhere on Finn', () => {
  it.each([
    ['/481274587', '481274587'],
    ['https://www.finn.no/480867891', '480867891'],
    ['/realestate/homes/ad.html?finnkode=479956382', '479956382'],
    ['/realestate/homes/ad/481331672', '481331672'],
    ['/realestate/ownershiphistory.html?finnkode=480871289', undefined],
    ['/realestate/homes/search.html?location=0.20061', undefined],
    ['https://evil.example/481274587', undefined],
    ['/12345', undefined],
  ])('%s', (href, id) => expect(linkedListingId(href)).toBe(id));
});

describe('panel room matches', () => {
  it('cover exactly the sections that get a panel', async () => {
    const { PANEL_LISTING_MATCHES, classifyUrl } = await import('../src/lib/finn/url');
    const toRe = (p: string) => new RegExp('^' + p.replace(/[.?]/g, '\\$&').replace(/\*/g, '.*') + '$');
    const hit = (u: string) => PANEL_LISTING_MATCHES.some((p) => toRe(p).test(u));
    for (const u of ['https://www.finn.no/realestate/homes/ad.html?finnkode=460645689', 'https://www.finn.no/realestate/lettings/ad.html?finnkode=462396276', 'https://www.finn.no/realestate/projectsingle/ad.html?finnkode=481331672']) {
      expect(hit(u)).toBe(true);
      expect(classifyUrl(u).type).toBe('listing');
    }
    for (const u of ['https://www.finn.no/realestate/plots/ad.html?finnkode=481370262', 'https://www.finn.no/realestate/businesssale/ad.html?finnkode=3', 'https://www.finn.no/realestate/homes/search.html?location=0.20061']) {
      expect(hit(u)).toBe(false);
      expect(classifyUrl(u).type).not.toBe('listing');
    }
  });
});
