import { describe, expect, it } from 'vitest';
import { estimateSalesCosts } from '../src/lib/cost';
import { affordability, finnSearchUpTo } from '../src/lib/lending';

describe('what can you afford', () => {
  it('needs an income', () => {
    expect(affordability({ equity: 500_000, grossIncomeYearly: 0, otherDebt: 0 })).toBeUndefined();
  });

  it('caps total debt at five times income, less other debt', () => {
    const a = affordability({ equity: 600_000, grossIncomeYearly: 700_000, otherDebt: 300_000, ratePct: 5 })!;
    expect(a.debtCap).toBe(3_500_000);
    expect(a.loanCap).toBe(3_200_000);
    expect(a.limitedBy).toBe('income');
    expect(a.freehold).toBe(3_800_000);
    expect(a.loan).toBe(3_200_000);
  });

  it('the equity ceiling leaves exactly 10 % plus purchase costs', () => {
    const a = affordability({ equity: 400_000, grossIncomeYearly: 2_000_000, otherDebt: 0 })!;
    expect(a.limitedBy).toBe('equity');
    // At the ceiling: price P = T − costs, and equity = 10 % of P + costs.
    const T = a.byEquityFreehold;
    const costs = (0.025 * T + 1300) / 1.025;
    const P = T - costs;
    expect(costs).toBeCloseTo(estimateSalesCosts(P, 'Selveier'), 0);
    expect(0.1 * P + costs).toBeCloseTo(400_000, 0);
    // Co-op homes pay no stamp duty, so the same equity goes further.
    expect(a.coop).toBeGreaterThan(a.freehold);
  });

  it('stress-tests at the rate plus 3 points, never below 7 %', () => {
    expect(affordability({ equity: 1e6, grossIncomeYearly: 800_000, otherDebt: 0, ratePct: 5 })!.stressRatePct).toBe(8);
    expect(affordability({ equity: 1e6, grossIncomeYearly: 800_000, otherDebt: 0, ratePct: 3.5 })!.stressRatePct).toBe(7);
    expect(affordability({ equity: 1e6, grossIncomeYearly: 800_000, otherDebt: 0 })!.stressRatePct).toBe(7);
  });

  it('links to Finn with a highest total price', () => {
    expect(finnSearchUpTo(3_800_000)).toBe('https://www.finn.no/realestate/homes/search.html?price_collective_to=3800000');
  });
});
