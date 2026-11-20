/**
 * Where travel time keeps its data, apart from the rest of the book:
 *   travel        TravelState  (on/off and the user's saved places)
 *   travelCache   TravelCache  (minutes per home and place, from Entur)
 */
import { browser } from 'wxt/browser';
import { DEFAULT_TRAVEL, sanitizeTravel, type TravelCache, type TravelState } from './travel';

const area = () => browser.storage.local;

export async function getTravel(): Promise<TravelState> {
  const r = await area().get('travel');
  return r.travel ? sanitizeTravel(r.travel) : DEFAULT_TRAVEL;
}

export async function saveTravel(next: TravelState): Promise<void> {
  await area().set({ travel: sanitizeTravel(next) });
}

export async function getTravelCache(): Promise<TravelCache> {
  const r = await area().get('travelCache');
  const c = r.travelCache;
  return c && typeof c === 'object' && !Array.isArray(c) ? (c as TravelCache) : {};
}

export async function setTravelCache(cache: TravelCache): Promise<void> {
  await area().set({ travelCache: cache });
}

export async function clearTravelCache(): Promise<void> {
  await area().remove('travelCache');
}

export function subscribeTravel(cb: (c: { travel?: TravelState; cache?: TravelCache }) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    const out: { travel?: TravelState; cache?: TravelCache } = {};
    if ('travel' in changes) out.travel = changes.travel.newValue ? sanitizeTravel(changes.travel.newValue) : DEFAULT_TRAVEL;
    if ('travelCache' in changes) out.cache = (changes.travelCache.newValue as TravelCache | undefined) ?? {};
    if (out.travel || out.cache) cb(out);
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}
