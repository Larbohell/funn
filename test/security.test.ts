import { afterEach, describe, expect, it, vi } from 'vitest';
import { finnImage, safeImageUrl, sanitizeFacts, sanitizeListing, sanitizeOffers, sanitizeSettings } from '../src/lib/sanitize';
import { fetchListingFacts, isFinnUrl } from '../src/lib/finn/fetch';
import { decodeTurboStream } from '../src/lib/finn/stream';
import { downloadIcs, viewingIcs } from '../src/ui/calendar';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { withSettingsDefaults } from '../src/lib/store';

describe('image URLs', () => {
  it('resizes any stored Finn image to the requested width', () => {
    expect(finnImage('https://images.finncdn.no/dynamic/1280w/item/1/a', 240)).toBe('https://images.finncdn.no/dynamic/240w/item/1/a');
    expect(finnImage('https://images.finncdn.no/dynamic/default/2026/a.jpg', 480)).toBe('https://images.finncdn.no/dynamic/480w/2026/a.jpg');
    expect(finnImage('https://evil.example/dynamic/default/a.jpg', 240)).toBeUndefined();
  });

  it("allows only Finn's image CDN over https", () => {
    expect(safeImageUrl('https://images.finncdn.no/dynamic/default/a.jpg')).toBe('https://images.finncdn.no/dynamic/default/a.jpg');
    expect(safeImageUrl('http://images.finncdn.no/a.jpg')).toBeUndefined();
    expect(safeImageUrl('https://evil.example/pixel.gif')).toBeUndefined();
    expect(safeImageUrl('https://images.finncdn.no.evil.example/a.jpg')).toBeUndefined();
    expect(safeImageUrl('https://user@images.finncdn.no/a.jpg')).toBeUndefined();
    expect(safeImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBeUndefined();
    expect(safeImageUrl({})).toBeUndefined();
  });
});

describe('imported listings', () => {
  it('rebuilds a listing from known fields only', () => {
    const l = sanitizeListing({
      id: '400000112',
      kind: 'rent',
      url: 'javascript:alert(1)',
      facts: {
        title: '  Nice flat  ',
        askingPrice: '1000',
        rentMonthly: 15000,
        imageUrl: 'https://tracker.example/p.gif',
        status: 'pwned',
        evil: '<img src=x onerror=alert(1)>',
        lat: 59.9,
        lng: 10.7,
        viewings: [{ start: '2026-12-01T12:00:00Z' }, { start: 'not a date' }, 'x'],
      },
      note: 42,
      tags: ['strong', '<b>', 'strong', { x: 1 }],
      rejected: { at: 5, reason: 'too dark' },
      overrides: { price: 4e6, sharedCostMonthly: -1, extrasMonthly: 1500, bogus: 1 },
      changes: [
        { at: 1, field: 'askingPrice', from: 1, to: 2 },
        { at: 1, field: '__proto__', from: 1, to: 2 },
        { at: 1, field: 'status', from: { a: 1 }, to: 'sold' },
      ],
      addedAt: 'yesterday',
      extra: 'dropped',
    })!;
    expect(l.url).toBe('https://www.finn.no/400000112');
    expect(l.kind).toBe('rent');
    expect(l.facts).toEqual({
      title: 'Nice flat',
      rentMonthly: 15000,
      lat: 59.9,
      lng: 10.7,
      viewings: [{ start: '2026-12-01T12:00:00Z' }],
    });
    expect(l.note).toBe('');
    expect(l.tags).toEqual(['strong']);
    expect(l.rejected).toEqual({ at: 5, reason: 'too dark' });
    expect(l.overrides).toEqual({ price: 4e6 });
    expect(l.changes).toEqual([{ at: 1, field: 'askingPrice', from: 1, to: 2 }]);
    expect(typeof l.addedAt).toBe('number');
    expect('extra' in l).toBe(false);
  });

  it('rejects entries without a real finnkode', () => {
    expect(sanitizeListing({ id: '../settings' })).toBeUndefined();
    expect(sanitizeListing({ id: 123456 })).toBeUndefined();
    expect(sanitizeListing(null)).toBeUndefined();
    expect(sanitizeListing('x')).toBeUndefined();
  });

  it('keeps the section of a clean finn.no URL', () => {
    expect(sanitizeListing({ id: '400000112', url: 'https://www.finn.no/realestate/project/ad.html?finnkode=400000112' })!.url).toBe(
      'https://www.finn.no/realestate/project/ad.html?finnkode=400000112',
    );
  });

  it('caps huge strings', () => {
    const l = sanitizeListing({ id: '400000112', note: 'x'.repeat(1e6), facts: { title: 'y'.repeat(1e5) } })!;
    expect(l.note.length).toBe(20_000);
    expect(l.facts.title!.length).toBe(500);
  });
});

describe('facts read from Finn', () => {
  it('drops foreign image hosts and wrong types', () => {
    expect(sanitizeFacts({ imageUrl: 'https://evil.example/x.jpg', area: Infinity, rooms: 3, petsAllowed: 'yes' })).toEqual({ rooms: 3 });
  });
});

describe('imported settings and offers', () => {
  it('falls back to defaults for every bad value', () => {
    const s = sanitizeSettings({ locale: 'xx', equity: '1e9', ratePct: 500, years: 25, autoCheck: 'no', tags: [{ id: 'a b', color: 'red' }], __proto__: { polluted: true } });
    expect(s).toEqual(DEFAULT_SETTINGS);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('defaults to Norwegian; English only when chosen; old "auto" becomes Norwegian', () => {
    expect(DEFAULT_SETTINGS.locale).toBe('nb');
    expect(sanitizeSettings({ locale: 'auto' }).locale).toBe('nb');
    expect(sanitizeSettings({ locale: 'en' }).locale).toBe('en');
    expect(sanitizeSettings({}).photoViewer).toBe(true);
    expect(sanitizeSettings({ photoViewer: false }).photoViewer).toBe(false);
  });

  it('re-checks Finn in the background only once the user has said yes', () => {
    expect(DEFAULT_SETTINGS.autoCheck).toBe(false);
    expect(DEFAULT_SETTINGS.autoCheckAsked).toBe(false);
    // Stored by 1.1 (on without asking): reads as off until the user answers.
    expect(withSettingsDefaults({ autoCheck: true }).autoCheck).toBe(false);
    expect(withSettingsDefaults({ autoCheck: true, autoCheckAsked: true }).autoCheck).toBe(true);
    expect(withSettingsDefaults({ autoCheck: false, autoCheckAsked: true }).autoCheck).toBe(false);
    expect(withSettingsDefaults({ autoCheck: true, autoCheckAsked: 'yes' as unknown as boolean }).autoCheck).toBe(false);
    expect(sanitizeSettings({ autoCheck: true, autoCheckAsked: true })).toMatchObject({ autoCheck: true, autoCheckAsked: true });
  });

  it('keeps valid tags', () => {
    const s = sanitizeSettings({ tags: [{ id: 'garden', label: 'Hage', color: 'green' }, { id: 'garden', color: 'blue' }] });
    expect(s.tags).toEqual([{ id: 'garden', label: 'Hage', color: 'green' }]);
  });

  it('keeps only well-formed offers', () => {
    const o = sanitizeOffers({ amount: -5, offers: [{ id: 'abc123', bank: 'DNB', ratePct: 5.1, feeMonthly: 50 }, { id: 'x', bank: '', ratePct: 1 }, 'junk'] });
    expect(o).toEqual({ amount: 0, offers: [{ id: 'abc123', bank: 'DNB', ratePct: 5.1, feeMonthly: 50, setupFee: 0, years: 30 }] });
  });
});

describe('background fetches', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('only talks to https://www.finn.no', async () => {
    expect(isFinnUrl('https://www.finn.no/123456789')).toBe(true);
    expect(isFinnUrl('http://www.finn.no/123456789')).toBe(false);
    expect(isFinnUrl('https://www.finn.no.evil.example/')).toBe(false);
    expect(isFinnUrl('https://www.finn.no:8443/')).toBe(false);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await fetchListingFacts('https://evil.example/', '123456789', 'buy')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ignores a response that was redirected away from Finn', async () => {
    const page = '<html><head><meta property="og:title" content="Flat"></head></html>';
    const reply = (url: string) => {
      const res = new Response(page, { headers: { 'content-type': 'text/html' } });
      Object.defineProperty(res, 'url', { value: url });
      return res;
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('https://www.finn.no/realestate/homes/ad.html?finnkode=123456789')));
    expect((await fetchListingFacts('https://www.finn.no/123456789', '123456789', 'buy'))?.title).toBe('Flat');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('https://evil.example/')));
    expect(await fetchListingFacts('https://www.finn.no/123456789', '123456789', 'buy')).toBeUndefined();
  });

  it('ignores non-HTML responses', async () => {
    const res = new Response('{}', { headers: { 'content-type': 'application/json' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
    expect(await fetchListingFacts('https://www.finn.no/123456789', '123456789', 'buy')).toBeUndefined();
  });
});

describe('turbo-stream decoding', () => {
  it('does not let a payload set an object prototype', () => {
    const out = decodeTurboStream(JSON.stringify([{ _1: 2, _3: 4 }, '__proto__', { _5: 6 }, 'ok', true, 'polluted', true])) as Record<string, unknown>;
    expect(out.ok).toBe(true);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(out.polluted).toBeUndefined();
  });

  it('survives absurdly deep nesting', () => {
    const n = 200_000;
    const data: unknown[] = [];
    for (let i = 0; i < n; i++) data.push([i + 1]);
    data.push(1);
    expect(() => decodeTurboStream(JSON.stringify(data))).not.toThrow();
  });
});

describe('calendar files', () => {
  it("can't be tricked into extra properties by a line break in a note", () => {
    const ics = viewingIcs({
      id: '1',
      start: '2026-12-01T12:00:00Z',
      title: 'Visning\r\nATTENDEE:mailto:x@evil.example',
      url: 'https://www.finn.no/1',
      note: 'a\rb\nc',
    });
    const lines = ics.split('\r\n');
    expect(lines.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
    expect(lines.find((l) => l.startsWith('SUMMARY:'))).toBe('SUMMARY:Visning\\nATTENDEE:mailto:x@evil.example');
  });
});

describe('saving a calendar file on a Finn page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never puts the file's link (which holds the note) into Finn's document", () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    const seen: Node[] = [];
    const observer = new MutationObserver((rs) => rs.forEach((r) => seen.push(...r.addedNodes)));
    observer.observe(document, { childList: true, subtree: true });
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'closed' });
    const button = document.createElement('button');
    root.append(button);
    const clicked: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(String(this.getRootNode() === root));
    });
    downloadIcs('a.ics', 'BEGIN:VCALENDAR', button);
    downloadIcs('b.ics', 'BEGIN:VCALENDAR');
    observer.takeRecords().forEach((r) => seen.push(...r.addedNodes));
    observer.disconnect();
    click.mockRestore();
    host.remove();
    expect(clicked).toEqual(['true', 'false']);
    expect(seen.filter((n) => n.nodeName === 'A')).toEqual([]);
  });
});
