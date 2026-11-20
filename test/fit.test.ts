import { describe, expect, it } from 'vitest';
import { monthlyCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { fitMark } from '../src/lib/fit';
import type { ListingFacts, Settings } from '../src/lib/types';

const s = (p: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  equity: 600_000,
  grossIncomeYearly: 800_000,
  loan: { offerId: 'o1', bank: 'Test', ratePct: 5, years: 30, feeMonthly: 50 },
  ...p,
});
const mark = (facts: ListingFacts, st: Settings, kind: 'buy' | 'rent' = 'buy') => fitMark(monthlyCost(kind, facts, {}, st), facts, st);

describe('fit marks', () => {
  it('leaves homes that fit unmarked', () => {
    expect(mark({ askingPrice: 3_000_000, ownershipType: 'Selveier' }, s())).toBeUndefined();
  });
  it('marks a home above the income ceiling', () => {
    // 5 × 800 000 + 600 000 = 4.6 mill.
    const m = mark({ askingPrice: 5_000_000, ownershipType: 'Selveier' }, s());
    expect(m?.kind).toBe('limit');
  });
  it('marks a home the equity cannot carry, with the equity missing', () => {
    const m = mark({ askingPrice: 4_000_000, ownershipType: 'Selveier' }, s({ equity: 300_000, grossIncomeYearly: 2_000_000 }));
    expect(m?.kind).toBe('equity');
    expect(m!.over).toBeGreaterThan(100_000);
  });
  it('marks over budget only when a budget is set, and the limit wins', () => {
    const f = { askingPrice: 3_000_000, ownershipType: 'Selveier' };
    expect(mark(f, s({ budgetMonthly: 0 }))).toBeUndefined();
    const m = mark(f, s({ budgetMonthly: 10_000 }));
    expect(m?.kind).toBe('budget');
    expect(m!.over).toBeGreaterThan(0);
    expect(mark({ ...f, askingPrice: 6_000_000 }, s({ budgetMonthly: 10_000 }))?.kind).toBe('limit');
  });
  it('marks rentals over budget, never over the borrowing limit', () => {
    expect(mark({ rentMonthly: 20_000 }, s({ budgetMonthly: 15_000 }), 'rent')?.kind).toBe('budget');
    expect(mark({ rentMonthly: 20_000 }, s({ grossIncomeYearly: 1 }), 'rent')).toBeUndefined();
  });
  it('can be turned off one by one', () => {
    expect(mark({ askingPrice: 5_000_000 }, s({ markOverLimit: false }))).toBeUndefined();
    expect(mark({ askingPrice: 3_000_000 }, s({ budgetMonthly: 10_000, markOverBudget: false }))).toBeUndefined();
  });
  it('says nothing without an income', () => {
    expect(mark({ askingPrice: 50_000_000 }, s({ grossIncomeYearly: 0 }))).toBeUndefined();
  });
});
