import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { editListings, listingKey, putListings, deleteListings } from '../src/lib/store';
import type { TrackedListing } from '../src/lib/types';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
  });
}

// Scripts on Finn's pages must never read the whole book: with 2,000 homes
// that is 2.8 MB and 100+ ms on every page load (perf reviews 2026-11-19 and
// 2026-11-20; the search overlay brought it back once). They read the homes
// they show and the small indexes the background keeps. A deliberate fallback
// is marked with a "whole book:" comment on its line or the line above.
describe('content scripts read only what they need', () => {
  const sources = [...files('src/content'), 'entrypoints/finn.content.ts', 'entrypoints/struck.content.ts', ...files('entrypoints/room.content')];
  const WHOLE = /useAllListings\(\s*\)|getListings\(\s*\)|storage\.local\.get\(\s*null\s*\)/;
  for (const f of sources) {
    it(f, () => {
      const lines = readFileSync(f, 'utf8').split('\n');
      const bad = lines
        .map((l, i) => ({ l, i }))
        .filter(({ l, i }) => WHOLE.test(l) && !/whole book:/.test(l) && !/whole book:/.test(lines[i - 1] ?? ''))
        .map(({ l, i }) => `${f}:${i + 1}: ${l.trim()}`);
      expect(bad).toEqual([]);
    });
  }
});

const home = (id: string): TrackedListing => ({ id, kind: 'buy', url: `https://www.finn.no/${id}`, facts: {}, note: '', tags: [], overrides: {}, addedAt: 1, updatedAt: 1, changes: [] });

// Bulk actions in the book write once: a thousand separate writes made every
// open tab re-render a thousand times (18 s with 2,000 homes).
describe('bulk edits are one storage write', () => {
  beforeEach(() => fakeBrowser.reset());
  it('editListings, putListings and deleteListings', async () => {
    const homes = Array.from({ length: 500 }, (_, i) => home(String(100000 + i)));
    const set = vi.spyOn(browser.storage.local, 'set');
    const remove = vi.spyOn(browser.storage.local, 'remove');
    await putListings(homes);
    await editListings(homes.map((l) => ({ id: l.id, kind: l.kind, url: l.url, facts: l.facts })), (l) => ({ ...l, rejected: { at: 5 } }));
    expect(set).toHaveBeenCalledTimes(2);
    const k = listingKey(homes[7].id);
    expect(((await browser.storage.local.get(k))[k] as TrackedListing).rejected?.at).toBe(5);
    await deleteListings(homes.map((l) => l.id));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(Object.keys(await browser.storage.local.get(null))).toHaveLength(0);
  });
});
