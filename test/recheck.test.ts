import { describe, expect, it, vi } from 'vitest';
import { newListing } from '../src/lib/store';
import { mergeFacts } from '../src/lib/tracking';
import { FORCE_MIN_AGE, GONE_RECHECK_AFTER, RECHECK_AFTER, isDue, pickDue, recheckRound, unseenChanges } from '../src/lib/recheck';
import type { TrackedListing } from '../src/lib/types';

const H = 60 * 60 * 1000;
const mk = (id: string, patch: Partial<TrackedListing> = {}): TrackedListing => ({
  ...newListing({ id, kind: 'buy', url: `https://www.finn.no/realestate/project/ad.html?finnkode=${id}`, facts: { askingPrice: 4_000_000, status: 'active' } }, 0),
  ...patch,
});

describe('which listings are due', () => {
  const now = 100 * 24 * H;
  it('checks active homes after 12 hours, gone ones after a week, struck ones never', () => {
    expect(isDue(mk('1', { checkedAt: now - RECHECK_AFTER }), now)).toBe(true);
    expect(isDue(mk('1', { checkedAt: now - RECHECK_AFTER + 1 }), now)).toBe(false);
    expect(isDue(mk('1', { checkedAt: now - RECHECK_AFTER, facts: { status: 'sold' } }), now)).toBe(false);
    expect(isDue(mk('1', { checkedAt: now - GONE_RECHECK_AFTER, facts: { status: 'sold' } }), now)).toBe(true);
    expect(isDue(mk('1', { rejected: { at: 0 } }), now)).toBe(false);
  });
  it('takes the stalest first, a few at a time', () => {
    const list = [mk('1', { checkedAt: 5 }), mk('2'), mk('3', { checkedAt: 3 })];
    expect(pickDue(list, now, 2).map((l) => l.id)).toEqual(['2', '3']);
  });
});

describe('a round of re-checks', () => {
  it('reads each due listing at its own Finn URL and records what it finds', async () => {
    const a = mk('1110000');
    const b = mk('2220000', { url: 'javascript:alert(1)' });
    const fetchFacts = vi.fn(async (url: string) => (url.includes('1110000') ? { askingPrice: 3_900_000 } : undefined));
    const recordFacts = vi.fn(async () => {});
    const res = await recheckRound({
      getListings: async () => new Map([['1110000', a], ['2220000', b]]),
      recordFacts,
      fetchFacts,
      sleep: async () => {},
      now: () => 10 * 24 * H,
    });
    expect(res).toEqual({ checked: 1, failed: 1 });
    expect(fetchFacts.mock.calls.map((c) => c[0])).toEqual([
      'https://www.finn.no/realestate/project/ad.html?finnkode=1110000',
      'https://www.finn.no/2220000',
    ]);
    expect(recordFacts).toHaveBeenCalledWith('1110000', { askingPrice: 3_900_000 }, true);
  });
});

describe('check now', () => {
  it('reads homes not yet due, but never one read in the last few minutes', async () => {
    const now = 10 * 24 * H;
    const fresh = mk('1110000', { checkedAt: now - FORCE_MIN_AGE + 1 });
    const older = mk('2220000', { checkedAt: now - FORCE_MIN_AGE });
    const fetchFacts = vi.fn(async () => ({ askingPrice: 1 }));
    await recheckRound(
      { getListings: async () => new Map([['1110000', fresh], ['2220000', older]]), recordFacts: async () => {}, fetchFacts, sleep: async () => {}, now: () => now },
      { force: true },
    );
    expect(fetchFacts.mock.calls.map((c) => (c as unknown as string[])[1])).toEqual(['2220000']);
  });
});

describe('unseen changes', () => {
  it('lists changes after the last look, newest first, skipping struck homes', () => {
    const l1 = mergeFacts(mk('1'), { askingPrice: 3_800_000 }, 50, true);
    const l2 = mergeFacts(mk('2'), { status: 'sold' }, 70, true);
    const l3 = { ...mergeFacts(mk('3'), { askingPrice: 1 }, 80, true), rejected: { at: 1 } };
    expect(unseenChanges([l1, l2, l3], 40).map((x) => x.listing.id)).toEqual(['2', '1']);
    expect(unseenChanges([l1, l2], 60).map((x) => x.listing.id)).toEqual(['2']);
  });
});
