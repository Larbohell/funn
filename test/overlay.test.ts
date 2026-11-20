import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { fitNotes } from '../src/lib/fit';
import { viewingClash } from '../src/lib/viewings';
import { bestOf } from '../src/content/CompareTray';
import type { Settings, TrackedListing } from '../src/lib/types';

const now = new Date('2026-11-20T10:00:00Z').getTime();
const s = (p: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...p });
const home = (id: string, p: Partial<TrackedListing> = {}): TrackedListing =>
  ({ id, kind: 'buy', url: `https://www.finn.no/${id}`, facts: { address: `Gate ${id}, Oslo` }, tags: [], note: '', changes: [], addedAt: now, ...p }) as TrackedListing;

describe('fit notes', () => {
  it('says nothing when no must-haves are set and nothing is known', () => {
    expect(fitNotes({ bedrooms: 1, area: 30 }, s())).toEqual([]);
  });
  it('checks bedrooms and size against what you want, misses first', () => {
    const n = fitNotes({ bedrooms: 3, area: 40 }, s({ wantBedrooms: 2, wantArea: 50 }));
    expect(n.map((x) => [x.kind, (x as { ok?: boolean }).ok])).toEqual([
      ['area', false],
      ['bedrooms', true],
    ]);
  });
  it('skips a must-have the card does not say', () => {
    expect(fitNotes({ area: 60 }, s({ wantBedrooms: 2 }))).toEqual([]);
  });
  it('adds seen and clash notes', () => {
    const other = home('2');
    const n = fitNotes({}, s(), { openedAt: now, clash: other });
    expect(n.map((x) => x.kind)).toEqual(['clash', 'seen']);
  });
});

describe('viewing clash', () => {
  const planned = home('2', {
    facts: { address: 'Gate 2', viewings: [{ start: '2026-11-22T12:00:00.000Z', end: '2026-11-22T13:00:00.000Z' }] },
    calendar: ['2026-11-22T12:00:00.000Z'],
  });
  it('finds a planned viewing at the same time', () => {
    expect(viewingClash([{ start: '2026-11-22T12:30:00.000Z' }], [planned], '1', now)?.id).toBe('2');
  });
  it('is quiet when another time works', () => {
    expect(viewingClash([{ start: '2026-11-22T12:30:00.000Z' }, { start: '2026-11-23T12:30:00.000Z' }], [planned], '1', now)).toBeUndefined();
  });
  it('ignores viewings not put in the calendar, and the home itself', () => {
    expect(viewingClash([{ start: '2026-11-22T12:30:00.000Z' }], [{ ...planned, calendar: [] }], '1', now)).toBeUndefined();
    expect(viewingClash([{ start: '2026-11-22T12:30:00.000Z' }], [planned], '2', now)).toBeUndefined();
  });
  it('ignores homes you ruled out', () => {
    expect(viewingClash([{ start: '2026-11-22T12:30:00.000Z' }], [{ ...planned, rejected: { at: now } }], '1', now)).toBeUndefined();
  });
});

describe('compare tray best values', () => {
  it('marks the lowest when values differ', () => {
    expect(bestOf([30_000, 25_000, undefined], true)).toEqual([false, true, false]);
  });
  it('marks nothing with one value or all equal', () => {
    expect(bestOf([30_000, undefined], true)).toEqual([false, false]);
    expect(bestOf([50, 50], false)).toEqual([false, false]);
  });
});

import { freeBand } from '../src/content/ads';
import { fromPage, holdKeys, setKeyHandler } from '../src/content/keys';

describe('quick look keeps clear of ads (verification 2026-11-20)', () => {
  const ad = (left: number, top: number, w: number, h: number) => {
    const el = document.createElement('advt-component');
    el.getBoundingClientRect = () => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON: () => ({}) });
    document.body.append(el);
    return el;
  };
  it('starts below a banner ad above the results', () => {
    const el = ad(215, 66, 1010, 150);
    expect(freeBand(246, 646, 62, window.innerHeight - 12).top).toBe(66 + 150 + 12);
    el.remove();
  });
  it('ends above an ad lower down in the column', () => {
    const el = ad(316, window.innerHeight - 200, 640, 400);
    expect(freeBand(488, 888, 62, window.innerHeight - 12).bottom).toBe(window.innerHeight - 200 - 12);
    el.remove();
  });
  it('may overlap Finn\'s side ad columns', () => {
    const col = document.createElement('div');
    col.className = 'banners__sticky-container';
    document.body.append(col);
    const el = ad(35, 66, 180, 700);
    col.append(el);
    expect(freeBand(0, 480, 62, 700)).toEqual({ top: 62, bottom: 700 });
    col.remove();
  });
  it('ignores ads beside the column', () => {
    const el = ad(35, 66, 180, 700);
    expect(freeBand(246, 646, 62, 700)).toEqual({ top: 62, bottom: 700 });
    el.remove();
  });
});

describe('browsing keys', () => {
  it('rest while the photo viewer is open', () => {
    const seen: string[] = [];
    setKeyHandler((e) => seen.push(e.key));
    fromPage(new KeyboardEvent('keydown', { key: 'j' }));
    const release = holdKeys();
    fromPage(new KeyboardEvent('keydown', { key: 'j' }));
    release();
    fromPage(new KeyboardEvent('keydown', { key: 'k' }));
    setKeyHandler(undefined);
    expect(seen).toEqual(['j', 'k']);
  });
});
