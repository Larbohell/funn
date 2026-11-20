import { describe, expect, it } from 'vitest';
import { buyCost, estimateSalesCosts, rentCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { annuityPayment, effectiveRate, totalCostOfCredit } from '../src/lib/loan';

const s = { ...DEFAULT_SETTINGS, equity: 500_000, loan: { offerId: 'a', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50 }, incomeMonthly: 0 };

describe('loan math', () => {
  it('matches a known annuity payment', () => {
    // 3 000 000 at 5 % over 30 years ≈ 16 104 kr/month
    expect(annuityPayment(3_000_000, 5, 30)).toBeCloseTo(16_104.65, 1);
  });
  it('handles zero interest', () => {
    expect(annuityPayment(120_000, 0, 10)).toBe(1_000);
  });
  it('effective rate exceeds nominal when there are fees', () => {
    const eff = effectiveRate(3_000_000, 5, 30, 50, 2_500);
    expect(eff).toBeGreaterThan(5.116); // 5 % nominal compounds monthly to 5.116 %
    expect(eff).toBeLessThan(5.2);
    expect(effectiveRate(3_000_000, 5, 30)).toBeCloseTo(5.116, 2);
  });
  it('total cost of credit includes fees', () => {
    const base = totalCostOfCredit(1_000_000, 5, 25);
    expect(totalCostOfCredit(1_000_000, 5, 25, 50, 1_000) - base).toBeCloseTo(50 * 300 + 1_000, 5);
  });
});

describe('buyCost', () => {
  const facts = {
    askingPrice: 3_890_000,
    salesCosts: 98_340,
    sharedCostMonthly: 450,
    municipalFeesYearly: 20_127,
    estateTaxYearly: 4_828,
    ownershipType: 'Selveier',
  };
  it('adds loan, fees, shared and municipal costs', () => {
    const c = buyCost(facts, {}, s);
    expect(c.loan).toBe(3_890_000 + 98_340 - 500_000);
    expect(c.municipal.amount).toBeCloseTo((20_127 + 4_828) / 12, 5);
    expect(c.monthly).toBeCloseTo(annuityPayment(c.loan, 5, 30) + 50 + 450 + c.municipal.amount, 5);
    expect(c.monthlyAfterTax).toBeLessThan(c.monthly);
    expect(c.priceSource).toBe('finn');
  });
  it('uses the price the user expects to pay', () => {
    const c = buyCost(facts, { price: 4_200_000 }, s);
    expect(c.price).toBe(4_200_000);
    expect(c.priceSource).toBe('you');
  });
  it('estimates purchase costs when missing', () => {
    expect(estimateSalesCosts(4_000_000, 'Selveier')).toBe(101_350);
    expect(estimateSalesCosts(4_000_000, 'Andel')).toBe(9_500);
    const c = buyCost({ askingPrice: 4_000_000, ownershipType: 'Andel' }, {}, s);
    expect(c.salesCostsSource).toBe('estimate');
  });
  it('flags missing equity under the 10 % rule, counting shared debt', () => {
    const c = buyCost({ askingPrice: 4_000_000, sharedDebt: 1_000_000, salesCosts: 5_000 }, {}, { ...s, equity: 300_000 });
    expect(c.equityNeeded).toBe(505_000);
    expect(c.equityShortfall).toBe(205_000);
  });
  it('ignores old stored living-cost estimates and overrides', () => {
    const old = { ...s, buyExtrasMonthly: 2_000 } as typeof s;
    const a = buyCost(facts, {}, s);
    const b = buyCost(facts, { extrasMonthly: 1_500 } as object, old);
    expect(b.monthly).toBe(a.monthly);
  });
  it('is incomplete without a price', () => {
    expect(buyCost({}, {}, s).incomplete).toBe(true);
  });
});

describe('rentCost', () => {
  it('takes the rent as the monthly cost, and works out what moving in costs', () => {
    const c = rentCost({ rentMonthly: 10_000, deposit: 30_000 }, {}, s);
    expect(c.monthly).toBe(10_000);
    expect(c.upfront).toBe(40_000);
    expect(c.depositMonths).toBe(3);
  });
  it('lets the user override the rent', () => {
    expect(rentCost({ rentMonthly: 10_000 }, { rentMonthly: 9_500 }, s).rent).toBe(9_500);
  });
});
