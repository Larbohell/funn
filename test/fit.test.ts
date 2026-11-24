import { describe, expect, it } from 'vitest';
import { monthlyCost } from '../src/lib/cost';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { fitMark, priceDrop } from '../src/lib/fit';
import type { ListingFacts, Settings, TrackedListing } from '../src/lib/types';

const s = (p: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  equity: 600_000,
  canBorrow: 4_000_000,
  canBorrowSet: true,
  equitySet: true,
  loan: { offerId: 'o1', bank: 'Test', ratePct: 5, years: 30, feeMonthly: 50 },
  ...p,
});
const mark = (facts: ListingFacts, st: Settings, kind: 'buy' | 'rent' = 'buy') => fitMark(monthlyCost(kind, facts, {}, st), facts, st);

describe('fit marks', () => {
  it('leaves homes that fit unmarked', () => {
    expect(mark({ askingPrice: 3_000_000, ownershipType: 'Selveier' }, s())).toBeUndefined();
  });
  it('marks a home above what the bank lends plus equity', () => {
    // 4 000 000 + 600 000 = 4.6 mill., and 5 mill. plus costs is above it.
    const m = mark({ askingPrice: 5_000_000, ownershipType: 'Selveier' }, s());
    expect(m?.kind).toBe('limit');
  });
  it('marks a home the equity cannot carry, with the equity missing', () => {
    const m = mark({ askingPrice: 4_000_000, ownershipType: 'Selveier' }, s({ equity: 300_000, canBorrow: 10_000_000 }));
    expect(m?.kind).toBe('equity');
    expect((m as { over: number }).over).toBeGreaterThan(100_000);
  });
  it('marks over budget only when a budget is set, and the limit wins', () => {
    const f = { askingPrice: 3_000_000, ownershipType: 'Selveier' };
    expect(mark(f, s({ budgetMonthly: 0 }))).toBeUndefined();
    const m = mark(f, s({ budgetMonthly: 10_000 }));
    expect(m?.kind).toBe('budget');
    expect((m as { over: number }).over).toBeGreaterThan(0);
    expect(mark({ ...f, askingPrice: 6_000_000 }, s({ budgetMonthly: 10_000 }))?.kind).toBe('limit');
  });
  it('marks rentals over budget, never over the borrowing limit', () => {
    expect(mark({ rentMonthly: 20_000 }, s({ budgetMonthly: 15_000 }), 'rent')?.kind).toBe('budget');
    expect(mark({ rentMonthly: 20_000 }, s({ canBorrow: 1 }), 'rent')).toBeUndefined();
  });
  it('never calls a home too expensive from example numbers', () => {
    // Nothing typed in Økonomi: the example loan and equity say nothing.
    const none = s({ canBorrow: undefined, canBorrowSet: false, equitySet: false, equity: DEFAULT_SETTINGS.equity });
    expect(mark({ askingPrice: 12_000_000, ownershipType: 'Selveier' }, none)).toBeUndefined();
    // Equity given but no loan amount: an equity shortfall is real, a limit is not.
    const eq = s({ canBorrow: undefined, canBorrowSet: false, equity: 100_000 });
    expect(mark({ askingPrice: 12_000_000, ownershipType: 'Selveier' }, eq)?.kind).toBe('equity');
  });
  it('counts shared debt toward the limit', () => {
    expect(mark({ askingPrice: 3_000_000, sharedDebt: 1_700_000, ownershipType: 'Andel' }, s())?.kind).toBe('limit');
  });

  const followed = (p: Partial<TrackedListing>): TrackedListing => ({
    id: '1', kind: 'buy', url: '', facts: { askingPrice: 3_000_000 }, note: '', tags: [], overrides: {}, addedAt: 0, updatedAt: 0, changes: [], ...p,
  });
  it('finds a price drop since the home was followed', () => {
    const l = followed({ changes: [{ at: 1, field: 'askingPrice', from: 3_200_000, to: 3_100_000 }, { at: 2, field: 'askingPrice', from: 3_100_000, to: 3_000_000 }] });
    expect(priceDrop(l, { askingPrice: 3_000_000 })).toBe(200_000);
    expect(priceDrop(followed({}), { askingPrice: 2_900_000 })).toBe(100_000);
    expect(priceDrop(followed({}), { askingPrice: 3_100_000 })).toBe(0);
    expect(priceDrop(undefined, { askingPrice: 1 })).toBe(0);
  });
  it('marks a price drop, then seen, below the money marks', () => {
    const f = { askingPrice: 2_800_000, ownershipType: 'Selveier' };
    const listing = followed({});
    expect(mark(f, s())).toBeUndefined();
    expect(fitMark(monthlyCost('buy', f, {}, s()), f, s(), { listing, openedAt: 5 })).toEqual({ kind: 'drop', by: 200_000 });
    expect(fitMark(monthlyCost('buy', f, {}, s()), f, s(), { listing: followed({ facts: f }), openedAt: 5 })).toEqual({ kind: 'seen', at: 5 });
    expect(fitMark(monthlyCost('buy', f, {}, s()), f, s(), { listing: followed({ facts: f }) })).toBeUndefined();
    const big = { ...f, askingPrice: 6_000_000 };
    expect(fitMark(monthlyCost('buy', big, {}, s()), big, s(), { listing: followed({ facts: { askingPrice: 7_000_000 } }), openedAt: 5 })?.kind).toBe('limit');
  });
});

import { equitySet, financesUnknown } from '../src/lib/finance';

describe('what the user has told us', () => {
  const none = { amount: 0, offers: [] };
  it('the starting equity alone is only an example', () => {
    expect(equitySet(DEFAULT_SETTINGS, none)).toBe(false);
    expect(equitySet({ ...DEFAULT_SETTINGS, equity: 750_000 }, none)).toBe(true);
    expect(equitySet({ ...DEFAULT_SETTINGS, together: true }, none)).toBe(true);
    // Typed, and it happens to be the example amount: still the user's own number.
    expect(equitySet({ ...DEFAULT_SETTINGS, equityGiven: true }, none)).toBe(true);
  });
  it('nothing in Økonomi until a loan amount or an equity is given', () => {
    expect(financesUnknown({ canBorrowSet: false, equitySet: false })).toBe(true);
    expect(financesUnknown({ canBorrowSet: true, equitySet: false })).toBe(false);
    expect(financesUnknown({ canBorrowSet: false, equitySet: true })).toBe(false);
  });
});

import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getSettings, saveSettings } from '../src/lib/store';

describe('equity typed at the example amount', () => {
  it('saving an equity marks it as given, so marks and the walk-through treat it as the user\'s own', async () => {
    fakeBrowser.reset();
    await saveSettings({ equity: DEFAULT_SETTINGS.equity });
    const s = await getSettings();
    expect(s.equityGiven).toBe(true);
    expect(equitySet(s, { amount: 0, offers: [] })).toBe(true);
  });
});
