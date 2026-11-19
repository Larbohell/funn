import { describe, expect, it } from 'vitest';
import { classifyUrl, finnkodeFromUrl } from '../src/lib/finn/url';

describe('classifyUrl', () => {
  it.each([
    ['https://www.finn.no/realestate/homes/ad.html?finnkode=481331672', { type: 'listing', id: '481331672', kind: 'buy' }],
    ['https://www.finn.no/realestate/lettings/ad.html?finnkode=481113273', { type: 'listing', id: '481113273', kind: 'rent' }],
    ['https://www.finn.no/realestate/lettingsexternal/ad.html?finnkode=481359027', { type: 'listing', id: '481359027', kind: 'rent' }],
    ['https://www.finn.no/realestate/project/ad.html?finnkode=456200378', { type: 'listing', id: '456200378', kind: 'buy' }],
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
