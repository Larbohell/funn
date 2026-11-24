/**
 * Relisted homes. Sellers often withdraw a home and list it again with a new
 * finnkode, often at a lower price. When a listing is a home the user
 * followed or ruled out under an earlier finnkode, we say so, and offer to
 * move the notes, tags and history over.
 *
 * A false match would put someone else's flat next to the user's notes, so
 * we only say it on hard evidence (relistEvidence), never on the address alone:
 * - the same matrikkel unit: kommune, gnr, bnr and seksjonsnummer, the
 *   official ID of the flat (or the andelsnummer in a borettslag); or, for a property with no seksjon, the same
 *   kommune/gnr/bnr plus the same flat number in the address (H0301), since
 *   a borettslag shares one gnr/bnr for the whole building; without a flat
 *   number only a detached house or cabin counts (one home per plot);
 * - or the same broker's case number (oppdragsnummer) at the same address.
 * Different matrikkel numbers always mean different homes. The earlier
 * finnkode must be lower (Finn hands them out in order) and of the same kind.
 *
 * Search cards carry no matrikkel, so a card only says "seen before" for a
 * match the listing page has confirmed (see confirmMatch).
 *
 * sameHome (the address rules) is kept to find earlier homes saved before we
 * stored the matrikkel: their IDs are read once from Finn, and to measure the
 * address rules against the matrikkel (scripts/measure).
 * The user can always say "not the same home", and we remember that.
 */
import { browser } from 'wxt/browser';
import { deleteListing, getListing, newListing, putListing, type ListingContext } from './store';
import { sanitizeFacts, MAX_PREVIOUS } from './sanitize';
import { MAX_CHANGES } from './tracking';
import type { ChangeEvent, ListingFacts, ListingKind, TrackedListing } from './types';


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

export type Evidence = 'same' | 'different' | 'unknown';

/**
 * Whether a matrikkel key names one home: a seksjonsnummer (s), a borettslag
 * andelsnummer (a), or the apartment number Finn gives some new-build units.
 */
const UNIT_PART = /;(?:a|s|apartmentNum)=\d+/g;
const sectionOf = (key: string) => new RegExp(UNIT_PART.source).test(key);
/** The key without its unit number: the plot (kommune-gnr/bnr and any festenummer). */
const plotOf = (key: string) => key.replace(UNIT_PART, '');

/**
 * Whether two listings are the same home by hard IDs: 'same' and
 * 'different' are certain; 'unknown' means the IDs don't settle it, and then
 * we say nothing.
 */
export function relistEvidence(a: ListingFacts, b: ListingFacts): Evidence {
  const byMatrikkel = matrikkelEvidence(a, b);
  if (byMatrikkel !== 'unknown') return byMatrikkel;
  const ca = a.caseNumber?.toLowerCase();
  if (ca && ca === b.caseNumber?.toLowerCase()) {
    const sameBroker = !differs(a.broker?.toLowerCase(), b.broker?.toLowerCase());
    const addr = normalizeAddress(a.address);
    if (sameBroker && addr && addr === normalizeAddress(b.address) && !differs(unitOf(a.address), unitOf(b.address))) return 'same';
  }
  return 'unknown';
}

/** Kinds of home that are one home per plot. */
const ONE_PER_PLOT = /enebolig|hytte|fritidsbolig|småbruk|gårdsbruk|landbruk/i;

function matrikkelEvidence(a: ListingFacts, b: ListingFacts): Evidence {
  const ma = a.matrikkel ?? [];
  const mb = b.matrikkel ?? [];
  if (!ma.length || !mb.length) return 'unknown';
  if (ma.some((k) => sectionOf(k) && mb.includes(k))) return 'same';
  const plotsB = new Set(mb.map(plotOf));
  if (!ma.some((k) => plotsB.has(plotOf(k)))) return 'different';
  const secA = ma.some((k) => sectionOf(k));
  const secB = mb.some((k) => sectionOf(k));
  // Two seksjoner on the same plot: two flats in one building.
  if (secA && secB) return 'different';
  // One seksjon against none: a flat and the whole property.
  if (secA !== secB) return 'unknown';
  // No seksjon: the gnr/bnr is the whole property, which can be a building of
  // flats (a borettslag, an aksjeselskap, or a listing that leaves the seksjon
  // out). The flat number in the address (H0301) tells flats apart; without
  // it, only a kind of home that is one per plot counts.
  const ua = unitOf(a.address);
  const ub = unitOf(b.address);
  if (differs(ua, ub)) return 'different';
  // A borettslag or a shared plot can span several street addresses (12 A and
  // 12 B both with an H0201, or two houses on one undivided plot), so these
  // rules also need the same street address. It narrows, never decides.
  const addr = normalizeAddress(a.address);
  if (!addr || addr !== normalizeAddress(b.address)) return 'unknown';
  if (differs(a.rooms, b.rooms) || differs(a.bedrooms, b.bedrooms) || differs(a.floor, b.floor)) return 'unknown';
  if (differs(a.propertyType?.toLowerCase(), b.propertyType?.toLowerCase())) return 'unknown';
  if (a.area != null && b.area != null && Math.abs(a.area - b.area) > 0.1 * Math.max(a.area, b.area)) return 'unknown';
  if (ua && ua === ub) return 'same';
  const kind = `${a.propertyType ?? ''} ${b.propertyType ?? ''}`;
  return ONE_PER_PLOT.test(a.propertyType ?? '') && ONE_PER_PLOT.test(b.propertyType ?? '') && !/leilighet|rekkehus|tomannsbolig|flermannsbolig/i.test(kind) ? 'same' : 'unknown';
}

/** True when a saved home has neither matrikkel nor case number, so relistEvidence can't judge it. */
export const lacksIds = (f: ListingFacts) => !f.matrikkel?.length && !f.caseNumber;

export interface RelistCandidate {
  id: string;
  kind: ListingKind;
  facts: ListingFacts;
}

const earlierSameKind = (current: RelistCandidate, l: TrackedListing, dismissed: readonly string[]) =>
  l.id !== current.id && l.kind === current.kind && !dismissed.includes(l.id) && Number(l.id) < Number(current.id);

/** The followed or ruled-out home that `current` is a relisting of, if any. */
export function findRelisted(
  current: RelistCandidate,
  book: Iterable<TrackedListing>,
  dismissed: readonly string[] = [],
): TrackedListing | undefined {
  let best: TrackedListing | undefined;
  for (const l of book) {
    if (!earlierSameKind(current, l, dismissed)) continue;
    if (relistEvidence(current.facts, l.facts) !== 'same') continue;
    // Several earlier listings: the most recent one carries the latest notes.
    if (!best || Number(l.id) > Number(best.id)) best = l;
  }
  return best;
}

/**
 * Earlier homes in the book that pass the address rules but were saved
 * without IDs: worth reading their IDs from Finn once, so relistEvidence can
 * decide. Only when the current listing has IDs to compare with.
 */
export function needsIdLookup(current: RelistCandidate, book: Iterable<TrackedListing>, dismissed: readonly string[] = []): TrackedListing[] {
  if (lacksIds(current.facts)) return [];
  const out: TrackedListing[] = [];
  for (const l of book) {
    if (earlierSameKind(current, l, dismissed) && lacksIds(l.facts) && sameHome(current.facts, l.facts)) out.push(l);
  }
  return out;
}

/* ---------------- Address index ---------------- */

/**
 * Storage key the background keeps with the book's homes by normalized street
 * address and by matrikkel number (see background.ts), so a listing page can
 * find possible relistings without reading the whole book.
 */
export const RELIST_INDEX_KEY = 'relistIndex';
export type RelistIndex = Record<string, string[]>;

/** The index keys for a home: its street address and each matrikkel number ("m:…"). */
export function indexKeys(f: ListingFacts): string[] {
  const a = normalizeAddress(f.address);
  return [...(a ? [a] : []), ...(f.matrikkel ?? []).map((k) => `m:${k}`)];
}

export function buildRelistIndex(book: Iterable<TrackedListing>): RelistIndex {
  const out: RelistIndex = {};
  for (const l of book) {
    for (const key of indexKeys(l.facts)) (out[key] ??= []).push(l.id);
  }
  return out;
}

export const priceField = (kind: ListingKind) => (kind === 'rent' ? 'rentMonthly' : 'askingPrice');

/* ---------------- Confirmed matches, for search cards ---------------- */

/**
 * Relistings the listing page confirmed by hard IDs: { [new finnkode]:
 * earlier finnkode }. Search cards carry no matrikkel, so they only show
 * these.
 */
export const CONFIRMED_KEY = 'relistConfirmed';
const MAX_CONFIRMED = 500;
export type Confirmed = Record<string, string>;

export async function getConfirmed(): Promise<Confirmed> {
  const r = await browser.storage.local.get(CONFIRMED_KEY);
  const v = r[CONFIRMED_KEY];
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Confirmed = {};
  for (const [k, p] of Object.entries(v)) if (/^\d{5,12}$/.test(k) && typeof p === 'string' && /^\d{5,12}$/.test(p)) out[k] = p;
  return out;
}

/** Remembers that listing `id` is a relisting of `previousId`, confirmed by hard IDs. */
export async function confirmMatch(id: string, previousId: string): Promise<void> {
  const all = await getConfirmed();
  if (all[id] === previousId) return;
  const next: Confirmed = { ...all, [id]: previousId };
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CONFIRMED))) delete next[k];
  await browser.storage.local.set({ [CONFIRMED_KEY]: next });
}

/** Earlier homes whose IDs we tried to read from Finn: { [finnkode]: time }. Tried again after a week. */
const LOOKUP_KEY = 'relistLookup';
export const LOOKUP_AGAIN_MS = 7 * 24 * 3600 * 1000;

export async function lookedUpRecently(id: string, now = Date.now()): Promise<boolean> {
  const r = await browser.storage.local.get(LOOKUP_KEY);
  const at = (r[LOOKUP_KEY] as Record<string, number> | undefined)?.[id];
  return typeof at === 'number' && now - at < LOOKUP_AGAIN_MS;
}

export async function noteLookup(id: string, now = Date.now()): Promise<void> {
  const r = await browser.storage.local.get(LOOKUP_KEY);
  const prev = r[LOOKUP_KEY];
  const all: Record<string, number> = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...(prev as Record<string, number>) } : {};
  for (const [k, at] of Object.entries(all)) if (typeof at !== 'number' || now - at > LOOKUP_AGAIN_MS) delete all[k];
  all[id] = now;
  await browser.storage.local.set({ [LOOKUP_KEY]: all });
}

/**
 * Reads an earlier home's matrikkel and case number from its Finn page and
 * stores them on the home, so relistEvidence can judge it. One page, only for
 * a saved home that passed the address rules; at most once a week per home.
 */
/** Homes whose page is being read right now, so one visit reads each once. */
const reading = new Set<string>();

export async function fillIds(prev: TrackedListing, read: (l: TrackedListing) => Promise<ListingFacts | undefined>): Promise<void> {
  if (reading.has(prev.id)) return;
  reading.add(prev.id);
  let facts: ListingFacts | undefined;
  try {
    if (await lookedUpRecently(prev.id)) return;
    facts = await read(prev);
  } finally {
    reading.delete(prev.id);
  }
  // Noted only once the page was read: leaving the page mid-read must not
  // put the home off for a week.
  await noteLookup(prev.id);
  if (!facts || lacksIds(facts)) return;
  const now = await getListing(prev.id);
  if (!now || !lacksIds(now.facts)) return;
  const ids = sanitizeFacts({ matrikkel: facts.matrikkel, caseNumber: facts.caseNumber });
  await putListing({ ...now, facts: { ...now.facts, ...ids } });
}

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
