/**
 * The photo gallery and floor plans of a Finn listing, read from the data
 * the page was rendered from. We only ever keep image addresses on Finn's
 * own CDN (and the user's choices about them), never the images.
 *
 * Shapes seen on live listings (Nov 2026):
 *   objectData.ad.images[]        { uri, width, height, description }  (all photos, floor plans included)
 *   <route>.floorPlanImages[]     same shape, floor plans only
 *   <route>.interiorImages[]      a subset of images, ignored
 */
import type { Photo } from '../types';
import { safeImageUrl } from '../sanitize';

type Json = Record<string, any>;

export interface Gallery {
  /** Photos in Finn's order, floor plans left out. */
  photos: Photo[];
  floorPlans: Photo[];
}

/** Listings carry up to ~90 photos; stay well clear of runaway data. */
const MAX_PHOTOS = 200;
export const MAX_FLOOR_PLANS = 8;
const MAX_CAPTION = 300;

/** One photo's identity, whatever size the URL asks for. */
export function photoKey(uri: string): string {
  return uri.replace(/\/dynamic\/[a-z0-9]+\//i, '/dynamic/default/');
}

function caption(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, MAX_CAPTION) : undefined;
}

function photo(v: unknown): Photo | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Json;
  const safe = safeImageUrl(o.uri ?? o.url);
  if (!safe) return undefined;
  const p: Photo = { uri: photoKey(safe) };
  const c = caption(o.description ?? o.caption ?? o.text);
  if (c) p.caption = c;
  if (typeof o.width === 'number' && o.width > 0) p.w = Math.round(o.width);
  if (typeof o.height === 'number' && o.height > 0) p.h = Math.round(o.height);
  return p;
}

function list(v: unknown, max: number): Photo[] {
  if (!Array.isArray(v)) return [];
  const out: Photo[] = [];
  const seen = new Set<string>();
  for (const x of v) {
    const p = photo(x);
    if (!p || seen.has(p.uri)) continue;
    seen.add(p.uri);
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/** `route` is the loader data of the listing route (the object holding objectData). */
export function galleryFromRoute(route: Json | undefined): Gallery {
  const ad: Json = route?.objectData?.ad ?? {};
  const floorPlans = list(route?.floorPlanImages ?? ad.floorPlanImages, MAX_PHOTOS);
  const planKeys = new Set(floorPlans.map((p) => p.uri));
  const photos = list(ad.images, MAX_PHOTOS).filter((p) => !planKeys.has(p.uri));
  return { photos, floorPlans };
}

/** Case- and accent-insensitive caption search: "bad" finds "Badet", "baderom". */
export function matchesCaption(p: Photo, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return fold(p.caption ?? '').includes(q);
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    // Drop accents but keep the ring of å (a letter of its own in Norwegian).
    .replace(/[\u0300-\u0309\u030b-\u036f]/g, '');

/**
 * The photos to step through on a search card, in the order the user sees
 * them in the gallery: their pinned photos first, then Finn's photos, then
 * the floor plans, leaving out every photo they hid. `start` is where the
 * photo the card shows now sits in that list, or -1 when it isn't in it (the
 * user hid Finn's cover photo): the first step forward then goes to the first
 * photo, and back to the last.
 */
export function cardSequence(gallery: Gallery, picks: { pinned: { uri: string }[]; hidden: string[] } | undefined, cover: string | undefined): { list: string[]; start: number } {
  const hidden = new Set(picks?.hidden ?? []);
  const known = new Set([...gallery.photos, ...gallery.floorPlans].map((p) => p.uri));
  const list: string[] = [];
  const add = (uri: string) => {
    if (!hidden.has(uri) && !list.includes(uri)) list.push(uri);
  };
  for (const p of picks?.pinned ?? []) if (known.has(p.uri)) add(p.uri);
  for (const p of gallery.photos) add(p.uri);
  for (const p of gallery.floorPlans) add(p.uri);
  // The card opens on Finn's cover, so the cover leads and the first press
  // forward lands on the user's pinned photos, not past them.
  const key = cover ? photoKey(cover) : undefined;
  const at = key ? list.indexOf(key) : -1;
  if (at > 0) list.unshift(...list.splice(at, 1));
  return { list, start: at < 0 ? -1 : 0 };
}

/** Where `by` steps from `at` lands in a list of `n`, going round at the ends. */
export function stepIndex(at: number, by: number, n: number): number {
  if (n <= 0) return -1;
  // From outside the list (-1), forward lands on the first and back on the last.
  if (at < 0) return by > 0 ? (by - 1) % n : (((n + by) % n) + n) % n;
  return (((at + by) % n) + n) % n;
}
