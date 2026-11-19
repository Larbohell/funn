import { describe, expect, it } from 'vitest';
import { buyCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { activeOffer, loanTerms, migrateLegacyLoan, withLoan } from '../src/lib/finance';
import { sanitizeOffers } from '../src/lib/sanitize';
import type { LoanOffer, OffersState } from '../src/lib/types';

const offer = (id: string, ratePct: number, extra: Partial<LoanOffer> = {}): LoanOffer => ({ id, bank: id.toUpperCase(), ratePct, feeMonthly: 50, setupFee: 0, years: 30, ...extra });
const state = (offers: LoanOffer[], selected?: string): OffersState => ({ amount: 0, offers, ...(selected ? { selected } : {}) });

describe('the offer in use', () => {
  it('is none without offers', () => {
    expect(activeOffer(state([]))).toBeUndefined();
    expect(loanTerms(state([]))).toBeUndefined();
  });
  it('is the only offer, selected or not', () => {
    expect(activeOffer(state([offer('dnb', 5)]))?.id).toBe('dnb');
    expect(activeOffer(state([offer('dnb', 5)], 'gone'))?.id).toBe('dnb');
  });
  it('is the selected one among several', () => {
    expect(activeOffer(state([offer('dnb', 5), offer('sb', 4.8)], 'sb'))?.id).toBe('sb');
  });
});

describe('monthly cost without an offer', () => {
  const facts = { askingPrice: 3_000_000, salesCosts: 80_000 };
  it('asks for an offer instead of inventing a rate', () => {
    const c = buyCost(facts, {}, withLoan(DEFAULT_SETTINGS, state([])));
    expect(c.incomplete).toBe(true);
    expect(c.missing).toBe('offer');
    expect(c.loan).toBe(2_580_000);
    expect(c.loanPayment).toBe(0);
  });
  it('uses the offer terms when there is one', () => {
    const c = buyCost(facts, {}, withLoan(DEFAULT_SETTINGS, state([offer('dnb', 5, { feeMonthly: 65 })])));
    expect(c.incomplete).toBe(false);
    expect(c.loanFee).toBe(65);
    expect(c.loanTerms?.bank).toBe('DNB');
  });
  it('needs no offer when equity covers it all', () => {
    const c = buyCost({ askingPrice: 400_000, salesCosts: 0 }, {}, withLoan(DEFAULT_SETTINGS, state([])));
    expect(c.incomplete).toBe(false);
  });
});

describe('moving old rate settings into an offer', () => {
  it('does nothing for settings without loan fields', () => {
    expect(migrateLegacyLoan({ equity: 1 }, state([]), 'Mitt anslag')).toBeUndefined();
    expect(migrateLegacyLoan(undefined, state([]), 'Mitt anslag')).toBeUndefined();
  });
  it('turns a typed-in rate into a selected offer', () => {
    const m = migrateLegacyLoan({ equity: 1, ratePct: 4.89, years: 25, loanFeeMonthly: 60 }, state([]), 'Mitt anslag')!;
    expect(m.settings).toEqual({ equity: 1 });
    expect(m.offers.offers).toHaveLength(1);
    expect(m.offers.offers[0]).toMatchObject({ bank: 'Mitt anslag', ratePct: 4.89, years: 25, feeMonthly: 60, setupFee: 0 });
    expect(m.offers.selected).toBe(m.offers.offers[0].id);
    // The result survives the import checks.
    expect(sanitizeOffers(m.offers)).toEqual(m.offers);
  });
  it('selects an existing offer with the same numbers instead of adding one', () => {
    const m = migrateLegacyLoan({ ratePct: 4.8, years: 30, loanFeeMonthly: 50 }, state([offer('dnb', 5), offer('sb', 4.8)]), 'x')!;
    expect(m.offers.offers).toHaveLength(2);
    expect(m.offers.selected).toBe('sb');
  });
  it('drops untouched defaults', () => {
    const m = migrateLegacyLoan({ ratePct: 5, years: 30, loanFeeMonthly: 50, locale: 'nb' }, state([]), 'x')!;
    expect(m.settings).toEqual({ locale: 'nb' });
    expect(m.offers.offers).toHaveLength(0);
  });
  it('is idempotent', () => {
    const m = migrateLegacyLoan({ ratePct: 4.2 }, state([]), 'x')!;
    expect(migrateLegacyLoan(m.settings, m.offers, 'x')).toBeUndefined();
  });
});
