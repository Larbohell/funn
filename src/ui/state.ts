/**
 * Preact hooks over the local store. Every view (listing panel, card
 * controls, dashboard) reads through these, so an edit in one tab shows up
 * everywhere at once.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { withLoan } from '../lib/finance';
import { getLastRecheck, getListing, getListings, getOffers, getOpened, getSeenAt, getSettings, subscribe, type LastRecheck } from '../lib/store';
import { resolveLocale, setLocale, setTogether } from '../lib/i18n';
import type { OffersState, Settings, TrackedListing } from '../lib/types';

export function applyLocale(s: Settings) {
  setLocale(resolveLocale(s.locale));
  setTogether(!!s.together);
}

/**
 * Settings, kept live, with `loan` filled in from the selected loan offer so
 * every cost shown uses the same terms.
 */
export function useSettings(): Settings | undefined {
  const [raw, setRaw] = useState<Settings>();
  const offers = useOffers();
  useEffect(() => {
    let alive = true;
    getSettings().then((s) => {
      if (!alive) return;
      applyLocale(s);
      setRaw(s);
    });
    const off = subscribe((c) => {
      if (c.settings) {
        applyLocale(c.settings);
        setRaw(c.settings);
      }
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return useMemo(() => (raw && offers ? withLoan(raw, offers) : undefined), [raw, offers]);
}

/** Listings the user opened (finnkode → time), kept live. */
export function useOpened(): Record<string, number> {
  const [opened, set] = useState<Record<string, number>>({});
  useEffect(() => {
    getOpened().then(set);
    return subscribe((c) => c.opened && set(c.opened));
  }, []);
  return opened;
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
export function useAllListings(enabled = true): Map<string, TrackedListing> | undefined {
  const [map, set] = useState<Map<string, TrackedListing>>();
  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled]);
  return map;
}

/**
 * The listings among `ids` that are in the book, kept live. Search pages use
 * this instead of `useAllListings` so a tab only ever reads the homes it
 * shows, however big the book grows. `undefined` until the first read.
 */
export function useListingsFor(ids: string[]): Map<string, TrackedListing> | undefined {
  const [map, set] = useState<Map<string, TrackedListing>>();
  const asked = useRef(new Set<string>());
  // Ids a change event has reported on; a slower read must not overwrite them.
  const live = useRef(new Set<string>());
  const mounted = useRef(true);
  const key = ids.join(',');
  useEffect(() => {
    const fresh = ids.filter((id) => !asked.current.has(id));
    if (!fresh.length && map) return;
    for (const id of fresh) asked.current.add(id);
    getListings(fresh).then((got) => {
      if (!mounted.current) return;
      set((prev) => {
        const next = new Map(prev ?? []);
        for (const [id, l] of got) if (!live.current.has(id)) next.set(id, l);
        return next;
      });
    });
  }, [key]);
  useEffect(() => {
    mounted.current = true;
    const off = subscribe((c) => {
      if (!c.listings.size) return;
      for (const id of c.listings.keys()) live.current.add(id);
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
      mounted.current = false;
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
