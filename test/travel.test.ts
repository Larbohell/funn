import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  MAX_CACHED,
  TRAVEL_TTL_MS,
  coordKey,
  lookup,
  missingFor,
  nextCommute,
  parseGeocode,
  parseRoute,
  parseTrip,
  placeKey,
  sanitizeTravel,
  searchPlaces,
  tripRequestBody,
  withResults,
  type Place,
} from '../src/lib/travel';
import { resetTravelJob, travelRoute, travelTimes } from '../src/lib/travelJob';
import { getTravel, getTravelCache, saveTravel } from '../src/lib/travelStore';
import { exportAll, importAll } from '../src/lib/store';
import { fitView, project } from '../src/ui/SlippyMap';

const work: Place = { id: 'p1', label: 'jobb', address: 'Karl Johans gate 1, Oslo', lat: 59.9114, lng: 10.7494 };
const home = { lat: 59.9495, lng: 10.7686 };

describe('Entur responses', () => {
  it('takes the shortest journey in minutes', () => {
    expect(parseTrip({ data: { trip: { tripPatterns: [{ duration: 1484 }, { duration: 1386 }, { duration: 1564 }] } } })).toBe(23);
  });
  it('returns null when Entur finds no journey, and throws on a broken answer', () => {
    expect(parseTrip({ data: { trip: { tripPatterns: [] } } })).toBeNull();
    expect(() => parseTrip({ errors: [{ message: 'x' }] })).toThrow();
    expect(parseTrip({ data: { trip: { tripPatterns: [{ duration: -5 }, { duration: 'x' }] } } })).toBeNull();
  });
  it('reads addresses from the geocoder, dropping junk', () => {
    const r = parseGeocode({
      features: [
        { geometry: { coordinates: [10.749404, 59.911378] }, properties: { label: 'Karl Johans gate 1, Oslo' } },
        { geometry: { coordinates: [10.749404, 59.911378] }, properties: { label: 'Karl Johans gate 1, Oslo' } },
        { geometry: { coordinates: [500, 59] }, properties: { label: 'Nowhere' } },
        { geometry: { coordinates: [10, 59] }, properties: { label: 42 } },
      ],
    });
    expect(r).toEqual([{ address: 'Karl Johans gate 1, Oslo', lat: 59.911378, lng: 10.749404 }]);
    expect(parseGeocode(null)).toEqual([]);
  });
  it('sends only coordinates and a time in a journey request', () => {
    const body = JSON.parse(tripRequestBody(home, work, '2026-11-24T08:00:00+01:00'));
    expect(body.variables).toEqual({
      from: { coordinates: { latitude: 59.9495, longitude: 10.7686 } },
      to: { coordinates: { latitude: 59.9114, longitude: 10.7494 } },
      dt: '2026-11-24T08:00:00+01:00',
    });
    expect(JSON.stringify(body)).not.toContain('jobb');
    expect(JSON.stringify(body)).not.toContain('Karl Johan');
  });
  it('does not search for fewer than three characters', async () => {
    const f = vi.fn();
    expect(await searchPlaces('ab', f as unknown as typeof fetch)).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('commute time', () => {
  it('is 08:00 Oslo time on the next weekday', () => {
    // Friday 20 Nov 2026 → Monday 23 Nov, winter time.
    expect(nextCommute(new Date('2026-11-20T10:00:00Z'))).toBe('2026-11-23T08:00:00+01:00');
    // Wednesday in June → Thursday, summer time.
    expect(nextCommute(new Date('2026-06-10T10:00:00Z'))).toBe('2026-06-11T08:00:00+02:00');
    // Saturday 23:30 in Oslo → Monday.
    expect(nextCommute(new Date('2026-11-21T22:30:00Z'))).toBe('2026-11-23T08:00:00+01:00');
  });
});

describe('travel cache', () => {
  it('knows which places are missing or stale', () => {
    const now = 1_800_000_000_000;
    const c = withResults({}, home, { [placeKey(work)]: 23 }, now);
    expect(missingFor(home, [work], c, now)).toEqual([]);
    expect(missingFor(home, [work], c, now + TRAVEL_TTL_MS + 1)).toEqual([work]);
    const moved = { ...work, lat: 59.92 };
    expect(missingFor(home, [moved], c, now)).toEqual([moved]);
    expect(lookup(home, [work, moved], c)).toEqual([
      { place: work, min: 23 },
      { place: moved, min: undefined },
    ]);
    expect(lookup(undefined, [work], c)).toEqual([{ place: work, min: undefined }]);
  });
  it('keeps at most MAX_CACHED homes, dropping the oldest', () => {
    let c = {};
    for (let i = 0; i <= MAX_CACHED; i++) c = withResults(c, { lat: 59 + i / 1000, lng: 10 }, { k: i }, 1000 + i);
    expect(Object.keys(c)).toHaveLength(MAX_CACHED);
    expect(c).not.toHaveProperty(coordKey({ lat: 59, lng: 10 }));
  });
});

describe('travel settings from storage or backups', () => {
  it('keeps two valid places and drops the rest', () => {
    const s = sanitizeTravel({
      enabled: 'yes',
      places: [work, { ...work, id: '<script>' }, { id: 'p3', label: 'x'.repeat(99), address: 'a', lat: 59, lng: 10, evil: 1 }, { id: 'p4', lat: 1, lng: 1 }],
    });
    expect(s.enabled).toBe(false);
    expect(s.places).toHaveLength(2);
    expect(s.places[1]).toEqual({ id: 'p3', label: 'x'.repeat(40), address: 'a', lat: 59, lng: 10 });
  });

  beforeEach(() => fakeBrowser.reset());

  it('a backup brings places along but never turns travel time on', async () => {
    await saveTravel({ enabled: true, places: [work] });
    const file = await exportAll('Boligbok');
    expect(file.travel).toEqual({ enabled: true, places: [work] });
    await saveTravel({ enabled: false, places: [] });
    await importAll(file);
    const stored = (await fakeBrowser.storage.local.get('travel')).travel as { enabled: boolean; places: Place[] };
    expect(stored.enabled).toBe(false);
    expect(stored.places).toEqual([work]);
  });
});

describe('background travel job', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    resetTravelJob();
  });
  const ok = (secs: number) => Promise.resolve(new Response(JSON.stringify({ data: { trip: { tripPatterns: [{ duration: secs }] } } })));

  it('sends nothing while travel time is off', async () => {
    const f = vi.fn(() => ok(600));
    await saveTravel({ enabled: false, places: [work] });
    await travelTimes([home], f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
  });

  it('works out each missing time once and stores it', async () => {
    const f = vi.fn(() => ok(1386));
    await saveTravel({ enabled: true, places: [work] });
    await travelTimes([home, home, { lat: 'x', lng: 1 }, { lat: 999, lng: 1 }], f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.entur.io/journey-planner/v3/graphql');
    expect((init.headers as Record<string, string>)['ET-Client-Name']).toBe('boligbok-browserextension');
    expect(init.credentials).toBe('omit');
    expect(lookup(home, [work], await getTravelCache())[0].min).toBe(23);
    await travelTimes([home], f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('backs off after a failure instead of hammering Entur', async () => {
    const f = vi.fn(() => Promise.resolve(new Response('', { status: 503 })));
    await saveTravel({ enabled: true, places: [work] });
    await travelTimes([home, { lat: 60, lng: 10 }, { lat: 61, lng: 10 }], f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await getTravelCache()).toEqual({});
  });

  it('sends nothing in Firefox once the location consent is taken back', async () => {
    vi.stubEnv('FIREFOX', true as never);
    const contains = vi.fn(async () => false);
    (fakeBrowser.permissions as unknown as { contains: typeof contains }).contains = contains;
    try {
      const f = vi.fn(() => ok(600));
      await saveTravel({ enabled: true, places: [work] });
      expect((await getTravel()).enabled).toBe(false);
      await travelTimes([home], f as unknown as typeof fetch);
      expect(contains).toHaveBeenCalled();
      expect(f).not.toHaveBeenCalled();
      contains.mockResolvedValue(true);
      expect((await getTravel()).enabled).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('map maths', () => {
  it('projects Oslo into the right zoom 12 tile', () => {
    const [x, y] = project(59.9139, 10.7522, 12);
    expect(Math.floor(x / 256)).toBe(2170);
    expect(Math.floor(y / 256)).toBe(1191);
  });
  it('fits all points inside the box', () => {
    const pts = [
      { id: 'a', lat: 59.9, lng: 10.7 },
      { id: 'b', lat: 59.95, lng: 10.8 },
    ];
    const v = fitView(pts, 800, 500);
    for (const p of pts) {
      const [x, y] = project(p.lat, p.lng, v.z);
      expect(Math.abs(x - v.cx)).toBeLessThan(400);
      expect(Math.abs(y - v.cy)).toBeLessThan(250);
    }
    expect(fitView(pts, 800, 500).z).toBeGreaterThan(10);
  });
});

describe('route details', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    resetTravelJob();
  });
  const leg = (mode: string, secs: number, start: string, end: string, from: string, to: string, extra: Record<string, unknown> = {}) => ({
    mode,
    duration: secs,
    distance: 500,
    aimedStartTime: `2026-11-23T${start}:00+01:00`,
    aimedEndTime: `2026-11-23T${end}:00+01:00`,
    fromPlace: { name: from },
    toPlace: { name: to },
    ...extra,
  });
  const answer = {
    data: {
      trip: {
        tripPatterns: [
          { duration: 2400, aimedStartTime: '2026-11-23T07:10:00+01:00', aimedEndTime: '2026-11-23T07:50:00+01:00', legs: [leg('foot', 2400, '07:10', '07:50', 'Origin', 'Destination')] },
          {
            duration: 1928,
            aimedStartTime: '2026-11-23T07:26:00+01:00',
            aimedEndTime: '2026-11-23T07:58:00+01:00',
            legs: [
              leg('foot', 577, '07:26', '07:36', 'Origin', 'Rødtvet'),
              leg('metro', 1140, '07:36', '07:55', 'Rødtvet', 'Stortinget', { line: { publicCode: '5' }, fromEstimatedCall: { destinationDisplay: { frontText: 'Ringen\u0007 via Tøyen' } } }),
              leg('foot', 211, '07:55', '07:58', 'Stortinget', 'Destination'),
            ],
          },
        ],
      },
    },
  };

  it('picks the shortest journey and keeps only clean fields', () => {
    const r = parseRoute(answer)!;
    expect(r.min).toBe(32);
    expect(r.legs.map((l) => l.mode)).toEqual(['foot', 'metro', 'foot']);
    expect(r.legs[0].from).toBe('');
    expect(r.legs[1]).toMatchObject({ line: '5', towards: 'Ringen via Tøyen', from: 'Rødtvet', to: 'Stortinget', min: 19 });
    expect(r.legs[2].to).toBe('');
    expect(parseRoute({ data: { trip: { tripPatterns: [] } } })).toBeNull();
    expect(() => parseRoute({})).toThrow();
  });

  it('asks Entur the same journey as for the minutes, and only while travel time is on', async () => {
    const f = vi.fn(() => Promise.resolve(new Response(JSON.stringify(answer))));
    await saveTravel({ enabled: false, places: [work] });
    expect(await travelRoute(home, work.id, f as unknown as typeof fetch)).toEqual({ error: true });
    expect(f).not.toHaveBeenCalled();
    await saveTravel({ enabled: true, places: [work] });
    expect(await travelRoute(home, 'nope', f as unknown as typeof fetch)).toEqual({ error: true });
    const a = await travelRoute(home, work.id, f as unknown as typeof fetch);
    expect('route' in a && a.route?.min).toBe(32);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    const minutesBody = JSON.parse(tripRequestBody(home, work, body.variables.dt));
    expect(body.variables).toEqual(minutesBody.variables);
    expect(init.credentials).toBe('omit');
    await travelRoute(home, work.id, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
