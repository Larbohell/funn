/**
 * Relisted homes. Sellers often withdraw a home and list it again with a new
 * finnkode, often at a lower price. When a listing looks like a home the user
 * followed or ruled out under an earlier finnkode, we say so, and offer to
 * move the notes, tags and history over.
 *
 * A false match would put someone else's flat next to the user's notes, so
 * the rule is strict and every part must agree:
 * - same kind (buy/rent), and the earlier finnkode is lower (Finn hands them
 *   out in order, so a relisting always has the higher one);
 * - same street address, after evening out spelling ("Sognsvn." / "Sognsveien");
 * - same postal code, or both pins within 100 m (search cards carry no postal
 *   code) and never more than 300 m apart when both have pins;
 * - living area within 3 % (brokers sometimes remeasure), and known on both;
 * - rooms, bedrooms, floor, property type and unit number (H0301) agree
 *   wherever both listings state them;
 * - the earlier listing isn't still for sale as far as we know (two flats on
 *   sale side by side in one building are siblings, not a relisting).
 * The user can always say "not the same home", and we remember that.
 */
import { browser } from 'wxt/browser';
import { deleteListing, getListing, newListing, putListing, type ListingContext } from './store';
import { sanitizeFacts, MAX_PREVIOUS } from './sanitize';
import { MAX_CHANGES } from './tracking';
import type { ChangeEvent, ListingFacts, ListingKind, TrackedListing } from './types';

/** How long an "active" status counts as current, before we stop trusting it. */
const ACTIVE_FRESH_MS = 3 * 24 * 3600 * 1000;

const SUFFIXES: [RegExp, string][] = [
  [/(veien|vegen|veiens|vn|vei|veg)$/, 'vei'],
  [/(gata|gaten|gate|gt)$/, 'gate'],
  [/(alléen|alleen|allé|alle)$/, 'alle'],
  [/(plassen|plass)$/, 'plass'],
  [/(stien|sti)$/, 'sti'],
  [/(bakken|bakke)$/, 'bakke'],
];

/** Unit number on Norwegian flats ("H0301"), if the address carries one. */
export function unitOf(address: string | undefined): string | undefined {
  return address?.match(/\b[hukl](\d{4})\b/i)?.[1];
}

/** "Sognsvn. 12 B, H0301" → "sognsvei 12b". */
export function normalizeAddress(address: string | undefined): string | undefined {
  if (!address) return undefined;
  // Search pages compare every card with every home in the book, so the same
  // few thousand addresses are normalized over and over: remember them.
  if (normalized.has(address)) return normalized.get(address);
  if (normalized.size > 5000) normalized.clear();
  const v = normalizeUncached(address);
  normalized.set(address, v);
  return v;
}

const normalized = new Map<string, string | undefined>();

function normalizeUncached(address: string): string | undefined {
  const base = address
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b[hukl]\d{4}\b/g, ' ')
    .replace(/[.,;:()'"«»]/g, ' ')
    .replace(/(\d+)\s+([a-z])\b/g, '$1$2')
    .trim()
    .split(/\s+/)
    .map((word) => {
      for (const [re, to] of SUFFIXES) if (re.test(word)) return word.replace(re, to);
      return word;
    })
    .join(' ');
  // A street with no number could be any home on it.
  return /\d/.test(base) ? base : undefined;
}

export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const pin = (f: ListingFacts) => (f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : undefined);
const differs = <T>(a: T | undefined, b: T | undefined) => a != null && b != null && a !== b;

/** True when two sets of facts describe the same home, by the rules above. */
export function sameHome(a: ListingFacts, b: ListingFacts): boolean {
  const addrA = normalizeAddress(a.address);
  if (!addrA || addrA !== normalizeAddress(b.address)) return false;
  if (differs(unitOf(a.address), unitOf(b.address))) return false;

  const pa = pin(a);
  const pb = pin(b);
  const distance = pa && pb ? metresBetween(pa, pb) : undefined;
  if (distance !== undefined && distance > 300) return false;
  const samePostal = a.postalCode != null && a.postalCode === b.postalCode;
  if (differs(a.postalCode, b.postalCode)) return false;
  if (!samePostal && !(distance !== undefined && distance <= 100)) return false;

  if (a.area == null || b.area == null) return false;
  if (Math.abs(a.area - b.area) > Math.max(1, 0.03 * Math.max(a.area, b.area))) return false;

  if (differs(a.rooms, b.rooms) || differs(a.bedrooms, b.bedrooms) || differs(a.floor, b.floor)) return false;
  if (differs(a.propertyType?.toLowerCase(), b.propertyType?.toLowerCase())) return false;
  return true;
}

export interface RelistCandidate {
  id: string;
  kind: ListingKind;
  facts: ListingFacts;
}

/** The followed or ruled-out home that `current` is a relisting of, if any. */
export function findRelisted(
  current: RelistCandidate,
  book: Iterable<TrackedListing>,
  dismissed: readonly string[] = [],
  now = Date.now(),
): TrackedListing | undefined {
  let best: TrackedListing | undefined;
  for (const l of book) {
    if (l.id === current.id || l.kind !== current.kind || dismissed.includes(l.id)) continue;
    if (!(Number(l.id) < Number(current.id))) continue;
    const stillForSale = (l.facts.status ?? 'active') === 'active' && l.checkedAt != null && now - l.checkedAt < ACTIVE_FRESH_MS;
    if (stillForSale) continue;
    if (!sameHome(current.facts, l.facts)) continue;
    // Several earlier listings: the most recent one carries the latest notes.
    if (!best || Number(l.id) > Number(best.id)) best = l;
  }
  return best;
}

/* ---------------- Address index ---------------- */

/**
 * Storage key the background keeps with the book's homes by normalized street
 * address (see background.ts), so a search page can find possible relistings
 * without reading the whole book.
 */
export const RELIST_INDEX_KEY = 'relistIndex';
export type RelistIndex = Record<string, string[]>;

export function buildRelistIndex(book: Iterable<TrackedListing>): RelistIndex {
  const out: RelistIndex = {};
  for (const l of book) {
    const a = normalizeAddress(l.facts.address);
    if (a) (out[a] ??= []).push(l.id);
  }
  return out;
}

export const priceField = (kind: ListingKind) => (kind === 'rent' ? 'rentMonthly' : 'askingPrice');

/* ---------------- "Not the same home" ---------------- */

const DISMISSED_KEY = 'relistDismissed';
const MAX_DISMISSED = 300;
type Dismissed = Record<string, string[]>;

export async function getDismissed(): Promise<Dismissed> {
  const r = await browser.storage.local.get(DISMISSED_KEY);
  const v = r[DISMISSED_KEY];
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Dismissed) : {};
}

/** Remembers that listing `id` is not a relisting of `previousId`. */
export async function dismissMatch(id: string, previousId: string): Promise<void> {
  const all = await getDismissed();
  const next: Dismissed = { ...all, [id]: [...new Set([...(all[id] ?? []), previousId])] };
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_DISMISSED))) delete next[k];
  await browser.storage.local.set({ [DISMISSED_KEY]: next });
}

/* ---------------- Moving notes over ---------------- */

/**
 * Folds the earlier listing into this one: notes (earlier first), tags, the
 * user's cost numbers except the bid, and the change history, plus one price
 * change across the relisting. A ruled-out home is not ruled out again on
 * its own: the earlier decision is kept on record, the user decides anew.
 * The earlier entry leaves the book. Returns the undo.
 */
export async function moveIntoRelisted(ctx: ListingContext, previousId: string, now = Date.now()): Promise<() => Promise<void>> {
  const prev = await getListing(previousId);
  const current = await getListing(ctx.id);
  if (!prev) return async () => {};
  const base = current ?? newListing(ctx, now);
  const field = priceField(ctx.kind);
  const was = prev.facts[field];
  const nowPrice = base.facts[field] ?? sanitizeFacts(ctx.facts)[field];
  const bridge: ChangeEvent[] = was != null && nowPrice != null && was !== nowPrice ? [{ at: now, field, from: was, to: nowPrice }] : [];
  const { price: _bid, ...prevOverrides } = prev.overrides;

  // Fields other features add to a listing come along; this listing's own win.
  const merged: TrackedListing = {
    ...prev,
    ...base,
    note: [prev.note.trim(), base.note.trim()].filter(Boolean).join('\n\n'),
    tags: [...new Set([...prev.tags, ...base.tags])],
    overrides: { ...prevOverrides, ...base.overrides },
    addedAt: Math.min(prev.addedAt, base.addedAt),
    updatedAt: now,
    changes: [...prev.changes, ...bridge, ...base.changes].slice(-MAX_CHANGES),
    previous: [
      ...(prev.previous ?? []),
      {
        id: prev.id,
        addedAt: prev.addedAt,
        ...(was != null ? { price: was } : {}),
        ...(prev.facts.status ? { status: prev.facts.status } : {}),
        ...(prev.rejected ? { rejected: prev.rejected } : {}),
      },
      ...(base.previous ?? []),
    ].slice(-MAX_PREVIOUS),
  };
  if (base.rejected) merged.rejected = base.rejected;
  else delete merged.rejected;
  if (base.checkedAt != null) merged.checkedAt = base.checkedAt;
  else delete merged.checkedAt;

  await putListing(merged);
  await deleteListing(prev.id);
  return async () => {
    await putListing(prev);
    if (current) await putListing(current);
    else await deleteListing(ctx.id);
  };
}
