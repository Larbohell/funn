/*
 * Tiltakssonen: 18.5 % instead of 22 % on interest for homes in Finnmark and
 * Karlsøy, Lyngen, Storfjord, Kåfjord, Skjervøy, Nordreisa and Kvænangen.
 */
import { describe, expect, it } from 'vitest';
import { buyCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { why } from '../src/lib/explain';
import { setLocale } from '../src/lib/i18n';
import { deductionRate, inTaxZone } from '../src/lib/taxZone';
import { afterTaxTip } from '../src/ui/afterTaxTip';
import type { ListingFacts, Settings } from '../src/lib/types';

describe('tax zone', () => {
  it('reads the kommune from the matrikkel number first', () => {
    expect(inTaxZone({ matrikkel: ['5601-12/34'] })).toBe(true); // Alta
    expect(inTaxZone({ matrikkel: ['5544-1/2'] })).toBe(true); // Nordreisa
    expect(inTaxZone({ matrikkel: ['5501-1/2'] })).toBe(false); // Tromsø
    expect(inTaxZone({ matrikkel: ['0301-207/1'], postalCode: '9500' })).toBe(false); // matrikkel wins
  });
  it('falls back to the postcode, then the place name', () => {
    expect(inTaxZone({ postalCode: '9510' })).toBe(true); // Alta
    expect(inTaxZone({ postalCode: '9152' })).toBe(true); // Sørkjosen, Nordreisa
    expect(inTaxZone({ postalCode: '9008' })).toBe(false); // Tromsø
    expect(inTaxZone({ city: 'Hammerfest' })).toBe(true);
    expect(inTaxZone({ city: 'Storslett' })).toBe(true);
    expect(inTaxZone({ city: 'Oslo' })).toBe(false);
    expect(inTaxZone({})).toBe(false);
  });
  it('gives 18.5 % there and 22 % elsewhere', () => {
    expect(deductionRate({ city: 'Kirkenes' })).toBe(0.185);
    expect(deductionRate({ city: 'Bergen' })).toBe(0.22);
  });
  it('uses the lower rate in the cost and in the words', () => {
    setLocale('nb');
    const s = { ...DEFAULT_SETTINGS, equity: 500_000, loan: { ratePct: 5, years: 30, feeMonthly: 50 } } as unknown as Settings;
    const f: ListingFacts = { id: '1', kind: 'buy', url: '', title: '', askingPrice: 3_000_000, ownershipType: 'Selveier', city: 'Alta' } as ListingFacts;
    const alta = buyCost(f, {}, s);
    const oslo = buyCost({ ...f, city: 'Oslo' }, {}, s);
    expect(alta.taxRate).toBe(0.185);
    expect(oslo.taxRate).toBe(0.22);
    expect(alta.taxDeduction).toBeCloseTo(((alta.interest + alta.loanFee) * 0.185), 6);
    expect(why.afterTax(alta)).toContain('18,5 % av');
    expect(why.afterTax(oslo)).toContain('22 % av');
    expect(afterTaxTip(alta, false)['data-bb-tip']).toContain('Du får 18,5 % av rentene');
  });
});
