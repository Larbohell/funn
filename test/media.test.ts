import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardSequence, galleryFromRoute, matchesCaption, photoKey, stepIndex } from '../src/lib/finn/media';
import { parseListingPage } from '../src/lib/finn/parse-listing';
import { sanitizeFacts, sanitizeListing, safeLinkUrl } from '../src/lib/sanitize';
import { coverImage } from '../src/ui/actions';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('gallery from a listing page', () => {
  const { facts, gallery } = parseListingPage(fixture('buy-ad.html'), 'buy', undefined, '100000001');

  it('lists the photos with captions, floor plans left out', () => {
    // 48 images on Finn, two of them floor plans.
    expect(gallery.photos).toHaveLength(46);
    expect(gallery.floorPlans).toHaveLength(2);
    expect(gallery.photos[0]).toMatchObject({ uri: expect.stringMatching(/^https:\/\/images\.finncdn\.no\/dynamic\/default\//), w: 1600, h: 900 });
    expect(gallery.photos[0].caption).toBe('Velkommen til Eksempelveien 12! Foto: Eksempelfoto');
    const plans = new Set(gallery.floorPlans.map((p) => p.uri));
    expect(gallery.photos.some((p) => plans.has(p.uri))).toBe(false);
  });

  it('keeps floor plans in the facts so Compare can show them', () => {
    expect(facts.floorPlans?.map((p) => p.caption)).toEqual([
      'Plantegning 1. etasje',
      expect.stringMatching(/^Plantegning loft\./),
    ]);
  });

  it('works for sold listings and rentals', () => {
    const sold = parseListingPage(fixture('sold-ad.html'), 'buy');
    expect(sold.gallery.photos.length).toBeGreaterThan(20);
    expect(sold.gallery.floorPlans.length).toBeGreaterThan(2);
    const rent = parseListingPage(fixture('rent-ad.html'), 'rent');
    expect(rent.gallery.photos).toHaveLength(10);
    expect(rent.gallery.floorPlans).toHaveLength(0);
    expect(rent.facts.floorPlans).toBeUndefined();
  });

  it('is empty when the embedded data belongs to another listing', () => {
    const other = parseListingPage(fixture('buy-ad.html'), 'buy', undefined, '123456789');
    expect(other.gallery).toEqual({ photos: [], floorPlans: [] });
  });
});

describe('galleryFromRoute', () => {
  it('drops foreign hosts, duplicates and junk', () => {
    const g = galleryFromRoute({
      objectData: {
        ad: {
          images: [
            { uri: 'https://images.finncdn.no/dynamic/default/a.jpg', description: '  Stue\n med  peis ' },
            { uri: 'https://images.finncdn.no/dynamic/1280w/a.jpg' },
            { uri: 'https://evil.example/pixel.gif', description: 'x' },
            { uri: 'javascript:alert(1)' },
            null,
            'nope',
          ],
        },
      },
      floorPlanImages: [{ uri: 'http://images.finncdn.no/dynamic/default/plan.jpg' }],
    });
    expect(g.photos).toEqual([{ uri: 'https://images.finncdn.no/dynamic/default/a.jpg', caption: 'Stue med peis' }]);
    expect(g.floorPlans).toEqual([]);
  });

  it('one photo has one identity, whatever size its URL asks for', () => {
    expect(photoKey('https://images.finncdn.no/dynamic/480w/x/y.jpg')).toBe('https://images.finncdn.no/dynamic/default/x/y.jpg');
  });
});

describe('caption search', () => {
  const p = (caption?: string) => ({ uri: 'u', caption });
  it('ignores case and accents but keeps å apart from a', () => {
    expect(matchesCaption(p('Badet er pusset opp i 2019'), 'bad')).toBe(true);
    expect(matchesCaption(p('Kjøkken med spiseplass'), 'KJØKKEN')).toBe(true);
    expect(matchesCaption(p('Entré'), 'entre')).toBe(true);
    expect(matchesCaption(p('Gårdsplass'), 'gard')).toBe(false);
    expect(matchesCaption(p(undefined), 'bad')).toBe(false);
    expect(matchesCaption(p(undefined), '  ')).toBe(true);
  });
});

describe('stored photo data is checked like everything else', () => {
  it('keeps safe floor plans, prospectus links and condition summaries', () => {
    const f = sanitizeFacts({
      floorPlans: [{ uri: 'https://images.finncdn.no/dynamic/960w/p.jpg', caption: 'Plan', w: 100, h: 50 }, { uri: 'https://x.example/p.jpg' }],
      prospectusUrl: 'https://krogsveen.no/kjope/1?utm_source=finnweb',
      condition: { tg3: 2, tg2: 9, tg3Items: ['Bad: gammelt', 42], evil: true },
    });
    expect(f.floorPlans).toEqual([{ uri: 'https://images.finncdn.no/dynamic/default/p.jpg', caption: 'Plan', w: 100, h: 50 }]);
    expect(f.prospectusUrl).toBe('https://krogsveen.no/kjope/1?utm_source=finnweb');
    expect(f.condition).toEqual({ tg3: 2, tg2: 9, tg3Items: ['Bad: gammelt'] });
  });

  it('refuses links that are not plain web pages', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'https://user:pw@broker.no/', 'https://broker.no:8443/', 'file:///etc/passwd', 'https://localhost/']) {
      expect(safeLinkUrl(bad)).toBeUndefined();
    }
    expect(sanitizeFacts({ prospectusUrl: 'javascript:alert(1)' }).prospectusUrl).toBeUndefined();
  });

  it('drops a condition summary without a TG3 reading', () => {
    expect(sanitizeFacts({ condition: { tg2: 4 } }).condition).toBeUndefined();
    expect(sanitizeFacts({ condition: { tg3: -1 } }).condition).toBeUndefined();
  });

  it('imports the user\'s photo picks from a backup, minus anything foreign', () => {
    const l = sanitizeListing({
      id: '123456',
      facts: { imageUrl: 'https://images.finncdn.no/dynamic/default/first.jpg' },
      photos: {
        pinned: [{ uri: 'https://images.finncdn.no/dynamic/480w/pin.jpg', caption: 'Stue' }, { uri: 'https://tracker.example/p.gif' }],
        hidden: ['https://images.finncdn.no/dynamic/default/h.jpg', 'https://images.finncdn.no/dynamic/default/pin.jpg', 7],
      },
    });
    expect(l?.photos).toEqual({
      pinned: [{ uri: 'https://images.finncdn.no/dynamic/default/pin.jpg', caption: 'Stue' }],
      hidden: ['https://images.finncdn.no/dynamic/default/h.jpg'],
    });
    expect(coverImage(l!)).toBe('https://images.finncdn.no/dynamic/default/pin.jpg');
    expect(sanitizeListing({ id: '123456', photos: { pinned: [], hidden: [] } })?.photos).toBeUndefined();
  });

  it('falls back to Finn\'s first photo as the cover', () => {
    expect(coverImage({ facts: { imageUrl: 'https://images.finncdn.no/dynamic/default/first.jpg' } })).toBe('https://images.finncdn.no/dynamic/default/first.jpg');
  });
});

describe('card photo sequence', () => {
  const u = (n: number) => `https://images.finncdn.no/dynamic/default/2026/11/x/${n}.jpg`;
  const gallery = { photos: [1, 2, 3, 4].map((n) => ({ uri: u(n) })), floorPlans: [{ uri: u(9) }] };
  it('is Finn order, floor plans last, starting at the card photo', () => {
    const s = cardSequence(gallery, undefined, u(1).replace('default', '480w'));
    expect(s.list).toEqual([u(1), u(2), u(3), u(4), u(9)]);
    expect(s.start).toBe(0);
  });
  it('puts pins right after the cover, so the first press shows them, and leaves hidden photos out', () => {
    const s = cardSequence(gallery, { pinned: [{ uri: u(3) }], hidden: [u(2), u(9)] }, u(1));
    expect(s.list).toEqual([u(1), u(3), u(4)]);
    expect(s.start).toBe(0);
    expect(s.list[stepIndex(s.start, 1, s.list.length)]).toBe(u(3));
  });
  it('puts pins first when the cover is hidden', () => {
    const s = cardSequence(gallery, { pinned: [{ uri: u(3) }], hidden: [u(1)] }, u(1));
    expect(s.list[stepIndex(s.start, 1, s.list.length)]).toBe(u(3));
  });
  it('starts outside the list when the card photo is hidden', () => {
    const s = cardSequence(gallery, { pinned: [], hidden: [u(1)] }, u(1));
    expect(s.start).toBe(-1);
    expect(stepIndex(s.start, 1, s.list.length)).toBe(0);
    expect(stepIndex(s.start, -1, s.list.length)).toBe(s.list.length - 1);
  });
  it('ignores pins from other listings', () => {
    expect(cardSequence(gallery, { pinned: [{ uri: u(77) }], hidden: [] }, u(1)).list[0]).toBe(u(1));
  });
  it('goes round at both ends', () => {
    expect(stepIndex(4, 1, 5)).toBe(0);
    expect(stepIndex(0, -1, 5)).toBe(4);
    expect(stepIndex(0, 2, 5)).toBe(2);
  });
});
