/**
 * Travel time for whatever homes a view shows. Reads the cache, and asks the
 * background script to work out any times that are missing. Does nothing
 * until the user has turned travel time on and saved a place.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { hasCoord, missingFor, placeKey, type LatLng, type TravelCache, type TravelState } from '../lib/travel';
import { getTravel, getTravelCache, subscribeTravel } from '../lib/travelStore';
import { t } from '../lib/i18n';

export interface TravelView {
  state: TravelState;
  cache: TravelCache;
}

/** Travel settings and cache, kept live. `undefined` while loading. */
export function useTravelData(): TravelView | undefined {
  const [state, setState] = useState<TravelState>();
  const [cache, setCache] = useState<TravelCache>();
  useEffect(() => {
    let alive = true;
    Promise.all([getTravel(), getTravelCache()]).then(([s, c]) => {
      if (!alive) return;
      setState(s);
      setCache(c);
    });
    const off = subscribeTravel((c) => {
      if (c.travel) setState(c.travel);
      if (c.cache) setCache(c.cache);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state && cache ? { state, cache } : undefined;
}

/** True when travel time is on and there is at least one place to measure to. */
export const travelActive = (v: TravelView | undefined): v is TravelView => !!v && v.state.enabled && v.state.places.length > 0;

/**
 * Travel data for these homes, asking the background for missing times once
 * per home and set of places.
 */
export function useTravel(homes: (Partial<LatLng> | undefined)[]): TravelView | undefined {
  const data = useTravelData();
  const asked = useRef(new Set<string>());
  const active = travelActive(data);
  const sig = active ? data.state.places.map(placeKey).join('|') : '';
  const pts = homes.filter(hasCoord);
  const ptsKey = pts.map((p) => `${p.lat},${p.lng}`).join(';');
  useEffect(() => {
    if (!active || !data) return;
    const need = pts.filter((p) => {
      const k = `${sig}@${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
      if (asked.current.has(k) || !missingFor(p, data.state.places, data.cache).length) return false;
      asked.current.add(k);
      return true;
    });
    if (!need.length) return;
    for (let i = 0; i < need.length; i += 40) {
      browser.runtime.sendMessage({ type: 'travel-times', points: need.slice(i, i + 40).map(({ lat, lng }) => ({ lat, lng })) }).catch(() => {});
    }
  }, [active, sig, ptsKey, data?.cache]);
  return data;
}

/** "34 min" style label. */
export function minutesLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} ${t('hoursShort')} ${m} min` : `${h} ${t('hoursShort')}`;
}

/** One short line per place: "34 min til jobb". */
export function travelLines(rows: { place: { label: string; address: string }; min: number | null | undefined }[]): { text: string; pending: boolean; none: boolean }[] {
  return rows.map(({ place, min }) => {
    const name = place.label || place.address;
    if (min === undefined) return { text: t('travelWorking'), pending: true, none: false };
    if (min === null) return { text: t('travelNoRoute', { place: name }), pending: false, none: true };
    return { text: t('travelTo', { min: minutesLabel(min), place: name }), pending: false, none: false };
  });
}
