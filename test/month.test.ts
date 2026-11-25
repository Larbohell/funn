/*
 * The month: pay → bokostnad + nedbetaling → what's left, and the three
 * verdicts. Numbers follow the sketches (41 000 kr pay, 22 000 wanted left,
 * 700 000 equity, 5.24 % over 30 years, 50 kr fee).
 */
import { describe, expect, it } from 'vitest';
import { buyCost, rentCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { canBorrow, borrowSource, withLoan } from '../src/lib/finance';
import { forHome, monthSplit, stressRate, wantLeft } from '../src/lib/month';
import type { ListingFacts, OffersState, Settings } from '../src/lib/types';

const offers: OffersState = { amount: 3_600_000, offers: [{ id: 'd', bank: 'DNB', ratePct: 5.24, years: 30, feeMonthly: 50, setupFee: 0 }] };
const s = (p: Partial<Settings> = {}) => withLoan({ ...DEFAULT_SETTINGS, equity: 700_000, equityGiven: true, incomeMonthly: 41_000, leftMonthly: 22_000, ...p }, offers);
const home = (askingPrice: number, sharedCostMonthly: number): ListingFacts => ({ askingPrice, sharedCostMonthly, ownershipType: 'Selveier', city: 'Oslo' }) as ListingFacts;

describe('the month', () => {
  it('splits the home into bokostnad and nedbetaling, and what is left adds up to the pay', () => {
    const st = s();
    const c = buyCost(home(3_450_000, 3_200), {}, st);
    const m = monthSplit(c, st)!;
    expect(Math.round(m.bo)).toBe(12_904);
    expect(Math.round(m.ned)).toBe(3_261);
    expect(Math.round(m.left)).toBe(24_835);
    expect(m.bo + m.ned + m.left).toBeCloseTo(41_000, 6);
    // Bokostnad is interest, fee and felleskostnader less the deduction.
    expect(m.bo).toBeCloseTo(c.interest + c.loanFee + 3_200 - c.taxDeduction, 6);
  });
  it('fine today and under the stress test: no verdict', () => {
    const st = s();
    const m = monthSplit(buyCost(home(2_950_000, 2_600), {}, st), st)!;
    expect(m.verdict).toBeUndefined();
    expect(Math.round(m.leftStress)).toBe(24_422);
  });
  it('fragile: fine today, too little left at the rate plus 3 points', () => {
    const st = s();
    const m = monthSplit(buyCost(home(3_450_000, 3_200), {}, st), st)!;
    expect(m.stressPct).toBeCloseTo(8.24, 6);
    expect(Math.round(m.extra)).toBe(4_086);
    expect(m.verdict).toBe('fragile');
  });
  it('tight: less left than wanted already today, which outranks fragile', () => {
    const st = s();
    const m = monthSplit(buyCost(home(3_800_000, 4_800), {}, st), st)!;
    expect(Math.round(m.left)).toBe(21_601);
    expect(m.verdict).toBe('tight');
  });
  it('the stress test never goes below 7 %', () => {
    expect(stressRate(3)).toBe(7);
    expect(stressRate(5.24)).toBeCloseTo(8.24, 6);
  });
  it('says nothing without pay', () => {
    const st = s({ incomeMonthly: 0 });
    expect(monthSplit(buyCost(home(3_450_000, 3_200), {}, st), st)).toBeUndefined();
  });
  it('renting is all bokostnad, and only tight applies', () => {
    const st = s();
    const ok = monthSplit(rentCost({ rentMonthly: 17_300 } as ListingFacts, {}, st), st)!;
    expect([ok.bo, ok.ned, ok.left, ok.verdict]).toEqual([17_300, 0, 23_700, undefined]);
    expect(monthSplit(rentCost({ rentMonthly: 21_800 } as ListingFacts, {}, st), st)!.verdict).toBe('tight');
  });
  it('reads an old monthly budget as pay minus budget until the new number is set', () => {
    expect(wantLeft({ incomeMonthly: 41_000, leftMonthly: 0, budgetMonthly: 19_000 })).toBe(22_000);
    expect(forHome({ incomeMonthly: 41_000, leftMonthly: 22_000, budgetMonthly: 0 })).toBe(19_000);
  });
  it('estimates what the bank lends as 5× gross income until the amount is typed', () => {
    const st = { ...DEFAULT_SETTINGS, incomeYearly: 680_000 };
    expect(canBorrow({ amount: 0, offers: [] }, st)).toBe(3_400_000);
    expect(borrowSource({ amount: 0, offers: [] }, st)).toBe('income');
    expect(canBorrow({ amount: 3_600_000, offers: [] }, st)).toBe(3_600_000);
    expect(withLoan(st, { amount: 0, offers: [] }).canBorrowSet).toBe(true);
    expect(withLoan({ ...DEFAULT_SETTINGS }, { amount: 0, offers: [] }).canBorrowSet).toBe(false);
  });
});
