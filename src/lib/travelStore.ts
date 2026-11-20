/**
 * Where travel time keeps its data, apart from the rest of the book:
 *   travel        TravelState  (on/off and the user's saved places)
 *   travelCache   TravelCache  (minutes per home and place, from Entur)
 */
import { browser } from 'wxt/browser';
import { DEFAULT_TRAVEL, sanitizeTravel, type TravelCache, type TravelState } from './travel';

const area = () => browser.storage.local;

/**
 * Firefox has its own consent for sending data out of an extension
 * (data_collection_permissions, Firefox 140+). The user can take it back in
 * the add-ons manager at any time, so travel time counts as on only while
 * Firefox still has it. Chrome and older Firefox versions don't have it.
 */
export async function locationConsent(): Promise<boolean> {
  if (!import.meta.env.FIREFOX) return true;
  try {
    return await browser.permissions.contains({ data_collection: ['locationInfo'] } as never);
  } catch {
    // Firefox before 140 doesn't know data_collection; the user's own click is the consent.
    return true;
  }
}

export async function getTravel(): Promise<TravelState> {
  const r = await area().get('travel');
  const state = r.travel ? sanitizeTravel(r.travel) : DEFAULT_TRAVEL;
  // Consent withdrawn in Firefox: nothing goes to Entur, and the book shows
  // travel time as off, so turning it on asks Firefox again.
  if (state.enabled && !(await locationConsent())) return { ...state, enabled: false };
  return state;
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
    if ('travelCache' in changes) out.cache = (changes.travelCache.newValue as TravelCache | undefined) ?? {};
    if ('travel' in changes) {
      // Through getTravel, so a withdrawn Firefox consent still reads as off.
      getTravel().then((travel) => cb({ ...out, travel }));
    } else if (out.cache) cb(out);
  };
  browser.storage.onChanged.addListener(handler);
  // Firefox: giving or taking back the location consent (in our own prompt
  // or the add-ons manager) turns travel time on or off. Extension pages
  // only; content scripts have no permissions API.
  const perms = import.meta.env.FIREFOX ? browser.permissions : undefined;
  const onPerms = () => getTravel().then((travel) => cb({ travel }));
  perms?.onAdded?.addListener(onPerms);
  perms?.onRemoved?.addListener(onPerms);
  return () => {
    browser.storage.onChanged.removeListener(handler);
    perms?.onAdded?.removeListener(onPerms);
    perms?.onRemoved?.removeListener(onPerms);
  };
}
