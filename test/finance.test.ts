import { describe, expect, it } from 'vitest';
import { buyCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { activeOffer, loanTerms, migrateLegacyLoan, myShare, splitMonthly, withLoan } from '../src/lib/finance';

const names = { me: 'Du', partner: 'Den andre' };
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

describe('buying together', () => {
  const base = { ...DEFAULT_SETTINGS, equity: 300_000, incomeMonthly: 40_000 };
  const partner = { name: 'Kari', equity: 700_000, incomeMonthly: 60_000 };
  it('adds up both buyers for costs and the borrowing limit', () => {
    const s = withLoan({ ...base, together: true, partner }, state([]));
    expect(s.household).toEqual({ equity: 1_000_000, incomeMonthly: 100_000 });
    const c = buyCost({ askingPrice: 4_000_000, salesCosts: 100_000 }, {}, withLoan({ ...base, together: true, partner }, state([offer('dnb', 5)])));
    expect(c.loan).toBe(3_100_000);
  });
  it('can borrow what the user typed, else the example', () => {
    expect(withLoan(base, state([])).canBorrow).toBe(3_000_000);
    expect(withLoan(base, state([])).canBorrowSet).toBe(false);
    const typed = withLoan(base, { ...state([]), amount: 4_200_000 });
    expect(typed.canBorrow).toBe(4_200_000);
    expect(typed.canBorrowSet).toBe(true);
  });
  it('is just the one buyer when alone, whatever the partner fields say', () => {
    expect(withLoan({ ...base, together: false, partner }, state([])).household?.equity).toBe(300_000);
  });
  it('splits the monthly cost by ownership, income or equally', () => {
    const s = { ...base, together: true, partner, myName: 'Lars' };
    expect(splitMonthly({ ...s, payBy: 'ownership', ownershipPct: 40 }, 10_000, names)).toEqual([{ name: 'Lars', amount: 4_000 }, { name: 'Kari', amount: 6_000 }]);
    expect(splitMonthly({ ...s, payBy: 'income' }, 10_000, names)?.map((p) => p.amount)).toEqual([4_000, 6_000]);
    expect(splitMonthly({ ...s, payBy: 'equal' }, 10_001, names)?.map((p) => p.amount)).toEqual([5_001, 5_000]);
    expect(splitMonthly({ ...s, together: false }, 10_000, names)).toBeUndefined();
    expect(myShare({ ...s, payBy: 'income', incomeMonthly: 0, partner: { ...partner, incomeMonthly: 0 } })).toBe(0.5);
  });
  it('never splits rent by ownership: renters own nothing', () => {
    const s = { ...base, together: true, partner, myName: 'Lars', payBy: 'ownership' as const, ownershipPct: 80 };
    expect(splitMonthly({ ...s, rentPayBy: 'equal' }, 10_000, names, 'rent')?.map((p) => p.amount)).toEqual([5_000, 5_000]);
    expect(splitMonthly({ ...s, rentPayBy: 'income' }, 10_000, names, 'rent')?.map((p) => p.amount)).toEqual([4_000, 6_000]);
    expect(splitMonthly(s, 10_000, names, 'buy')?.map((p) => p.amount)).toEqual([8_000, 2_000]);
  });
});

describe('offer amounts in backups', () => {
  it('keeps a positive amount per offer and drops junk', () => {
    const s = sanitizeOffers({ amount: 0, offers: [
      { id: 'a', bank: 'A', ratePct: 5, feeMonthly: 0, setupFee: 0, years: 30, amount: 3_100_000 },
      { id: 'b', bank: 'B', ratePct: 5, feeMonthly: 0, setupFee: 0, years: 30, amount: 'lots' },
      { id: 'c', bank: 'C', ratePct: 5, feeMonthly: 0, setupFee: 0, years: 30, amount: -4 },
    ] });
    expect(s.offers.map((o) => o.amount)).toEqual([3_100_000, undefined, undefined]);
    expect('amount' in s.offers[1]).toBe(false);
  });
});
