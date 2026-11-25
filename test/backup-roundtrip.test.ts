import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizeListing, sanitizeOffers, sanitizeSettings } from '../src/lib/sanitize';

// Storage exactly as Funn (then named Boligbok) 1.1.0 wrote it (e2e/fixtures/profile-1.1.0.json).
const profile = JSON.parse(readFileSync(resolve(__dirname, '../e2e/fixtures/profile-1.1.0.json'), 'utf8')) as Record<string, unknown>;
const listings = Object.entries(profile).filter(([k]) => k.startsWith('listing:')).map(([, v]) => v as Record<string, unknown>);

/** Key order doesn't matter; values do. */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)])) : v;

describe('backup round trip', () => {
  it('a real book survives a backup unchanged, timestamps and history included', () => {
    expect(listings.length).toBeGreaterThan(3);
    for (const l of listings) expect(canon(sanitizeListing(JSON.parse(JSON.stringify(l))))).toEqual(canon(l));
  });

  it('keeps when a home was ruled out and its price history', () => {
    const struck = listings.find((l) => l.rejected) as { id: string; rejected: { at: number } };
    expect(sanitizeListing(struck)?.rejected?.at).toBe(struck.rejected.at);
    const changed = listings.find((l) => (l.changes as unknown[]).length) as { changes: unknown[] };
    expect(sanitizeListing(changed)?.changes).toEqual(changed.changes);
  });

  it('settings and offers come back as they were', () => {
    expect(sanitizeOffers(profile.offers)).toEqual(profile.offers);
    const s = sanitizeSettings(profile.settings) as unknown as Record<string, unknown>;
    // Income and other debt were dropped with the purchase calculator; old backups still carry them.
    const dropped = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([f]) => f !== 'grossIncomeYearly' && f !== 'otherDebt')) : v);
    for (const [k, v] of Object.entries(profile.settings as object)) if (k in s) expect([k, s[k]]).toEqual([k, k === 'partner' ? { incomeYearly: 0, ...(dropped(v) as object) } : v]);
  });
});
