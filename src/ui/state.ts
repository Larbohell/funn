/**
 * Preact hooks over the local store. Every view (listing panel, card
 * controls, dashboard) reads through these, so an edit in one tab shows up
 * everywhere at once.
 */
import { useEffect, useState } from 'preact/hooks';
import { getLastRecheck, getListing, getListings, getOffers, getSeenAt, getSettings, subscribe, type LastRecheck } from '../lib/store';
import { resolveLocale, setLocale } from '../lib/i18n';
import type { OffersState, Settings, TrackedListing } from '../lib/types';

export function applyLocale(s: Settings) {
  setLocale(resolveLocale(s.locale));
}

export function useSettings(): Settings | undefined {
  const [settings, set] = useState<Settings>();
  useEffect(() => {
    let alive = true;
    getSettings().then((s) => {
      if (!alive) return;
      applyLocale(s);
      set(s);
    });
    const off = subscribe((c) => {
      if (c.settings) {
        applyLocale(c.settings);
        set(c.settings);
      }
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return settings;
}

export function useOffers(): OffersState | undefined {
  const [offers, set] = useState<OffersState>();
  useEffect(() => {
    getOffers().then(set);
    return subscribe((c) => c.offers && set(c.offers));
  }, []);
  return offers;
}

/** One listing; `null` while loading, `undefined` when not in the book. */
export function useListing(id: string | undefined): TrackedListing | undefined | null {
  const [listing, set] = useState<TrackedListing | undefined | null>(null);
  useEffect(() => {
    if (!id) return set(undefined);
    let alive = true;
    set(null);
    getListing(id).then((l) => alive && set(l));
    const off = subscribe((c) => {
      if (c.listings.has(id)) set(c.listings.get(id));
    });
    return () => {
      alive = false;
      off();
    };
  }, [id]);
  return listing;
}

/** Every listing in the book, kept live. */
export function useAllListings(): Map<string, TrackedListing> | undefined {
  const [map, set] = useState<Map<string, TrackedListing>>();
  useEffect(() => {
    let alive = true;
    getListings().then((m) => alive && set(m));
    const off = subscribe((c) => {
      if (!c.listings.size) return;
      set((prev) => {
        const next = new Map(prev ?? []);
        for (const [id, l] of c.listings) {
          if (l) next.set(id, l);
          else next.delete(id);
        }
        return next;
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return map;
}

export function useSeenAt(): number | undefined {
  const [v, set] = useState<number>();
  useEffect(() => {
    getSeenAt().then(set);
    return subscribe((c) => c.seenAt !== undefined && set(c.seenAt));
  }, []);
  return v;
}

export function useLastRecheck(): LastRecheck | undefined {
  const [v, set] = useState<LastRecheck>();
  useEffect(() => {
    getLastRecheck().then(set);
    return subscribe((c) => c.lastRecheck && set(c.lastRecheck));
  }, []);
  return v;
}
