/**
 * Travel time by public transport, from Entur's open journey planner
 * (https://developer.entur.org). Strictly opt-in: nothing here runs until the
 * user turns travel time on in the book.
 *
 * What is sent to Entur: the coordinates of a home and of the user's saved
 * place (for a journey), or the text typed into the place search (for an
 * address lookup), plus the ET-Client-Name header Entur asks every client to
 * send. Nothing else: no notes, tags, prices or anything that names the user.
 *
 * The network calls run in the background script (journeys) and the book
 * (address search), never in a content script on finn.no.
 */
import { BRAND } from '../brand';
import { dateFormat } from './format';

export const ENTUR_ORIGIN = 'https://api.entur.io';
const JOURNEY_URL = `${ENTUR_ORIGIN}/journey-planner/v3/graphql`;
const GEOCODER_URL = `${ENTUR_ORIGIN}/geocoder/v1/autocomplete`;
/** Entur asks clients to identify the app (not the user) as "<org>-<app>". */
const CLIENT_NAME = `${BRAND.slug}-browserextension`;

export const MAX_PLACES = 2;
/** A computed time is reused for this long; timetables change slowly. */
export const TRAVEL_TTL_MS = 30 * 24 * 3600_000;
/** The travel cache keeps at most this many homes (about 70 bytes each). Big
 *  enough for a big book: a cache smaller than the homes the book shows would
 *  drop times only to ask Entur for them again on the next visit. */
export const MAX_CACHED = 2500;
/** The commute is planned to arrive at this local time on a weekday. */
export const ARRIVE_AT = '08:00';

export interface Place {
  id: string;
  /** What the user calls it: "jobb", "barnehagen". */
  label: string;
  /** The address Entur found, as shown to the user. */
  address: string;
  lat: number;
  lng: number;
}

export interface TravelState {
  enabled: boolean;
  places: Place[];
}

export const DEFAULT_TRAVEL: TravelState = { enabled: false, places: [] };

/** minutes per place key; `null` = Entur found no journey. */
export interface TravelEntry {
  at: number;
  min: Record<string, number | null>;
}

export type TravelCache = Record<string, TravelEntry>;

export interface LatLng {
  lat: number;
  lng: number;
}

const validCoord = (p: Partial<LatLng> | undefined): p is LatLng =>
  !!p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

export const hasCoord = validCoord;

/** About 10 m of precision: two homes in the same building share a time. */
export function coordKey(p: LatLng): string {
  return `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
}

/** A place's key changes with its position, so moving a place invalidates its times. */
export const placeKey = (p: Place) => coordKey(p);

/** UTC offset of Europe/Oslo at an instant, as "+01:00". */
export function osloOffset(at: Date): string {
  try {
    const part = dateFormat('en-US', { timeZone: 'Europe/Oslo', timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    const m = part?.match(/GMT([+-]\d{2}):?(\d{2})?/);
    if (m) return `${m[1]}:${m[2] ?? '00'}`;
  } catch {
    /* older engines */
  }
  // Norway: CEST from the last Sunday of March to the last Sunday of October.
  const mth = at.getUTCMonth();
  return mth > 2 && mth < 9 ? '+02:00' : '+01:00';
}

/**
 * The next weekday after today at 08:00 Oslo time, so every home is measured
 * against the same ordinary morning instead of whatever time it is now.
 */
export function nextCommute(now: Date = new Date()): string {
  const osloDate = (d: Date) => dateFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(d); // YYYY-MM-DD
  const d = new Date(now.getTime());
  for (let i = 0; i < 8; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    const ymd = osloDate(d);
    const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay();
    if (dow >= 1 && dow <= 5) return `${ymd}T${ARRIVE_AT}:00${osloOffset(new Date(`${ymd}T12:00:00Z`))}`;
  }
  return `${osloDate(d)}T${ARRIVE_AT}:00+01:00`;
}

const TRIP_QUERY =
  'query($from:Location!,$to:Location!,$dt:DateTime!){trip(from:$from,to:$to,dateTime:$dt,arriveBy:true,numTripPatterns:3){tripPatterns{duration}}}';

export function tripRequestBody(from: LatLng, to: LatLng, dateTime: string): string {
  const loc = (p: LatLng) => ({ coordinates: { latitude: Number(p.lat.toFixed(5)), longitude: Number(p.lng.toFixed(5)) } });
  return JSON.stringify({ query: TRIP_QUERY, variables: { from: loc(from), to: loc(to), dt: dateTime } });
}

/** Shortest journey in whole minutes, or null when Entur found none. */
export function parseTrip(json: unknown): number | null {
  const patterns = (json as { data?: { trip?: { tripPatterns?: unknown } } })?.data?.trip?.tripPatterns;
  if (!Array.isArray(patterns)) throw new Error('bad-response');
  const secs = patterns
    .map((p) => (p as { duration?: unknown })?.duration)
    .filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d >= 0 && d < 7 * 24 * 3600);
  if (!secs.length) return null;
  return Math.max(1, Math.round(Math.min(...secs) / 60));
}

type Fetch = typeof fetch;

const headers = { 'ET-Client-Name': CLIENT_NAME };

export async function fetchTripMinutes(from: LatLng, to: LatLng, dateTime: string, f: Fetch = fetch): Promise<number | null> {
  const res = await f(JOURNEY_URL, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: tripRequestBody(from, to, dateTime),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!res.ok) throw new Error(`entur-${res.status}`);
  return parseTrip(await res.json());
}

export interface FoundPlace {
  address: string;
  lat: number;
  lng: number;
}

export function parseGeocode(json: unknown): FoundPlace[] {
  const feats = (json as { features?: unknown })?.features;
  if (!Array.isArray(feats)) return [];
  const out: FoundPlace[] = [];
  for (const f of feats) {
    const c = (f as { geometry?: { coordinates?: unknown } })?.geometry?.coordinates;
    const label = (f as { properties?: { label?: unknown } })?.properties?.label;
    if (!Array.isArray(c) || typeof label !== 'string') continue;
    const p = { lat: c[1] as number, lng: c[0] as number };
    if (!validCoord(p)) continue;
    const address = label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
    if (address && !out.some((o) => o.address === address)) out.push({ address, ...p });
  }
  return out.slice(0, 6);
}

export async function searchPlaces(text: string, f: Fetch = fetch, signal?: AbortSignal): Promise<FoundPlace[]> {
  const q = text.trim().slice(0, 120);
  if (q.length < 3) return [];
  const url = `${GEOCODER_URL}?${new URLSearchParams({ text: q, size: '6', lang: 'no' })}`;
  const res = await f(url, { headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!res.ok) throw new Error(`entur-${res.status}`);
  return parseGeocode(await res.json());
}

/** Places whose time for `home` is missing or stale. */
export function missingFor(home: LatLng, places: Place[], cache: TravelCache, now = Date.now()): Place[] {
  const e = cache[coordKey(home)];
  const fresh = e && now - e.at < TRAVEL_TTL_MS;
  return places.filter((p) => !fresh || !(placeKey(p) in e.min));
}

/**
 * Minutes from a home to each place, as far as the cache knows:
 * a number, `null` (no journey found) or `undefined` (not worked out yet).
 */
export function lookup(home: LatLng | undefined, places: Place[], cache: TravelCache | undefined): { place: Place; min: number | null | undefined }[] {
  const e = home && validCoord(home) ? cache?.[coordKey(home)] : undefined;
  return places.map((place) => ({ place, min: e ? e.min[placeKey(place)] : undefined }));
}

/** Adds results to the cache, dropping the oldest homes past MAX_CACHED. */
export function withResults(cache: TravelCache, home: LatLng, results: Record<string, number | null>, now = Date.now()): TravelCache {
  const k = coordKey(home);
  const prev = cache[k];
  const keepOld = prev && now - prev.at < TRAVEL_TTL_MS ? prev.min : {};
  const next: TravelCache = { ...cache, [k]: { at: prev && prev.min === keepOld ? prev.at : now, min: { ...keepOld, ...results } } };
  const keys = Object.keys(next);
  if (keys.length > MAX_CACHED) {
    keys.sort((a, b) => next[a].at - next[b].at);
    for (const old of keys.slice(0, keys.length - MAX_CACHED)) delete next[old];
  }
  return next;
}

/** Travel settings from storage or a backup file, every field checked. */
export function sanitizeTravel(raw: unknown): TravelState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const places: Place[] = [];
  for (const x of Array.isArray(o.places) ? o.places.slice(0, 20) : []) {
    if (places.length >= MAX_PLACES) break;
    const p = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');
    const id = typeof p.id === 'string' && /^[\w-]{1,64}$/.test(p.id) ? p.id : '';
    const pos = { lat: p.lat as number, lng: p.lng as number };
    if (!id || !validCoord(pos)) continue;
    places.push({ id, label: str(p.label, 40), address: str(p.address, 200), ...pos });
  }
  return { enabled: o.enabled === true, places };
}
