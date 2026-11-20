/**
 * Background side of travel time: works out missing journeys one at a time
 * and stores them. Runs only when the user has turned travel time on.
 */
import { coordKey, fetchRoute, fetchTripMinutes, hasCoord, missingFor, nextCommute, placeKey, withResults, type LatLng, type Route } from './travel';
import { getTravel, getTravelCache, setTravelCache } from './travelStore';

const MAX_POINTS = 60;
/** Homes worked out between writes to the cache. */
const SAVE_EVERY = 8;
let queue: Promise<void> = Promise.resolve();
const pending = new Set<string>();
/** After a failure, wait before asking Entur again. */
let pausedUntil = 0;

type Fetch = typeof fetch;

export function travelTimes(raw: unknown, f: Fetch = fetch): Promise<void> {
  const points: LatLng[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, MAX_POINTS) : []) {
    const p = { lat: (x as LatLng)?.lat, lng: (x as LatLng)?.lng };
    if (!hasCoord(p)) continue;
    const k = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
    if (pending.has(k)) continue;
    pending.add(k);
    points.push(p);
  }
  if (!points.length) return queue;
  queue = queue.then(() => run(points, f)).catch(() => {});
  return queue;
}

async function run(points: LatLng[], f: Fetch) {
  // Results are stored in small batches, not one write per home: the cache is
  // one storage key, and every write is copied to each open page of ours.
  let unsaved: { home: LatLng; results: Record<string, number | null> }[] = [];
  const flush = async () => {
    if (!unsaved.length) return;
    const batch = unsaved;
    unsaved = [];
    // Turned off meanwhile: the cache was cleared and must stay empty.
    if (!(await getTravel()).enabled) return;
    let cache = await getTravelCache();
    for (const { home, results } of batch) cache = withResults(cache, home, results);
    await setTravelCache(cache);
  };
  try {
    const travel = await getTravel();
    if (!travel.enabled || !travel.places.length) return;
    const dt = nextCommute();
    let cache = await getTravelCache();
    for (const home of points) {
      if (Date.now() < pausedUntil) return;
      // The user may have turned travel time off meanwhile.
      if (!(await getTravel()).enabled) return;
      const missing = missingFor(home, travel.places, cache);
      if (!missing.length) continue;
      const results: Record<string, number | null> = {};
      for (const place of missing) {
        try {
          results[placeKey(place)] = await fetchTripMinutes(home, place, dt, f);
        } catch {
          pausedUntil = Date.now() + 60_000;
          break;
        }
      }
      if (!Object.keys(results).length) continue;
      unsaved.push({ home, results });
      cache = withResults(cache, home, results);
      if (unsaved.length >= SAVE_EVERY) {
        await flush();
        cache = await getTravelCache();
      }
    }
  } finally {
    await flush().catch(() => {});
    for (const p of points) pending.delete(`${p.lat.toFixed(4)},${p.lng.toFixed(4)}`);
  }
}

/**
 * Route details for one home and place, asked for when the user opens a
 * travel line. The request is the same journey the minutes came from (the
 * same coordinates and morning), so nothing new reaches Entur. Answers are
 * kept in memory only, never stored.
 */
const routes = new Map<string, { at: number; route: Route | null }>();
const ROUTE_KEEP = 30;
const ROUTE_TTL_MS = 6 * 3600_000;

export async function travelRoute(rawHome: unknown, rawPlace: unknown, f: Fetch = fetch): Promise<{ route: Route | null } | { error: true }> {
  const home = { lat: (rawHome as LatLng)?.lat, lng: (rawHome as LatLng)?.lng };
  const travel = await getTravel();
  const place = travel.places.find((p) => p.id === rawPlace);
  if (!travel.enabled || !place || !hasCoord(home)) return { error: true };
  const dt = nextCommute();
  const key = `${coordKey(home)}>${placeKey(place)}@${dt}`;
  const hit = routes.get(key);
  if (hit && Date.now() - hit.at < ROUTE_TTL_MS) return { route: hit.route };
  if (Date.now() < pausedUntil) return { error: true };
  try {
    const route = await fetchRoute(home, place, dt, f);
    routes.delete(key);
    routes.set(key, { at: Date.now(), route });
    while (routes.size > ROUTE_KEEP) routes.delete(routes.keys().next().value!);
    return { route };
  } catch {
    return { error: true };
  }
}

/** For tests. */
export function resetTravelJob() {
  routes.clear();
  queue = Promise.resolve();
  pending.clear();
  pausedUntil = 0;
}
