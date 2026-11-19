/**
 * Local storage. Nothing leaves the browser.
 *
 * Keys:
 *   settings            Settings
 *   offers              OffersState
 *   listing:<finnkode>  TrackedListing
 *   schemaVersion       number
 */
import { browser } from 'wxt/browser';
import { DEFAULT_OFFERS, DEFAULT_SETTINGS } from './defaults';
import { mergeFacts } from './tracking';
import type { ListingFacts, ListingKind, OffersState, Settings, TrackedListing } from './types';

export const SCHEMA_VERSION = 1;
const LISTING_PREFIX = 'listing:';
const area = () => browser.storage.local;

export const listingKey = (id: string) => `${LISTING_PREFIX}${id}`;

export function withSettingsDefaults(s: Partial<Settings> | undefined): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  if (!Array.isArray(merged.tags) || !merged.tags.length) merged.tags = DEFAULT_SETTINGS.tags;
  return merged;
}

export async function getSettings(): Promise<Settings> {
  const r = await area().get('settings');
  return withSettingsDefaults(r.settings as Partial<Settings> | undefined);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await area().set({ settings: next });
  return next;
}

export async function getOffers(): Promise<OffersState> {
  const r = await area().get('offers');
  return { ...DEFAULT_OFFERS, ...((r.offers as OffersState) ?? {}) };
}

export async function saveOffers(offers: OffersState): Promise<void> {
  await area().set({ offers });
}

export async function getListing(id: string): Promise<TrackedListing | undefined> {
  const key = listingKey(id);
  const r = await area().get(key);
  return r[key] as TrackedListing | undefined;
}

export async function getListings(ids?: string[]): Promise<Map<string, TrackedListing>> {
  const r = await area().get(ids ? ids.map(listingKey) : null);
  const out = new Map<string, TrackedListing>();
  for (const [k, v] of Object.entries(r)) {
    if (k.startsWith(LISTING_PREFIX)) out.set(k.slice(LISTING_PREFIX.length), v as TrackedListing);
  }
  return out;
}

export async function putListing(listing: TrackedListing): Promise<void> {
  await area().set({ [listingKey(listing.id)]: listing });
}

export async function deleteListing(id: string): Promise<void> {
  await area().remove(listingKey(id));
}

export interface ListingContext {
  id: string;
  kind: ListingKind;
  url: string;
  facts: ListingFacts;
}

export function newListing(ctx: ListingContext, now = Date.now()): TrackedListing {
  return {
    id: ctx.id,
    kind: ctx.kind,
    url: ctx.url,
    facts: { ...ctx.facts },
    note: '',
    tags: [],
    overrides: {},
    addedAt: now,
    updatedAt: now,
    changes: [],
  };
}

/**
 * Applies a user edit, adding the listing to the book if it isn't there yet.
 * Reads fresh from storage first so concurrent tabs don't clobber each other.
 */
export async function editListing(
  ctx: ListingContext,
  edit: (l: TrackedListing) => TrackedListing,
): Promise<TrackedListing> {
  const current = (await getListing(ctx.id)) ?? newListing(ctx);
  const next = { ...edit(current), updatedAt: Date.now() };
  await putListing(next);
  return next;
}

/**
 * Records facts read from Finn for a listing the user already follows.
 * Untracked listings are ignored: we only remember what the user cares about.
 */
export async function recordFacts(
  id: string,
  facts: ListingFacts,
  complete: boolean,
): Promise<TrackedListing | undefined> {
  const current = await getListing(id);
  if (!current) return undefined;
  const next = mergeFacts(current, facts, Date.now(), complete);
  if (JSON.stringify(next) !== JSON.stringify(current)) await putListing(next);
  return next;
}

export type StoreChange = {
  settings?: Settings;
  offers?: OffersState;
  listings: Map<string, TrackedListing | undefined>;
};

/** Calls back with every change made by any tab or extension page. */
export function subscribe(cb: (change: StoreChange) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    const out: StoreChange = { listings: new Map() };
    for (const [k, c] of Object.entries(changes)) {
      if (k === 'settings') out.settings = withSettingsDefaults(c.newValue as Partial<Settings>);
      else if (k === 'offers') out.offers = { ...DEFAULT_OFFERS, ...((c.newValue as OffersState) ?? {}) };
      else if (k.startsWith(LISTING_PREFIX)) out.listings.set(k.slice(LISTING_PREFIX.length), c.newValue as TrackedListing | undefined);
    }
    cb(out);
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}

export interface ExportFile {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  settings: Settings;
  offers: OffersState;
  listings: TrackedListing[];
}

export async function exportAll(appName: string): Promise<ExportFile> {
  const [settings, offers, listings] = await Promise.all([getSettings(), getOffers(), getListings()]);
  return {
    app: appName,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    offers,
    listings: [...listings.values()],
  };
}

/** Imports a backup. Listings in the file replace those with the same id. */
export async function importAll(file: ExportFile): Promise<number> {
  if (!file || !Array.isArray(file.listings)) throw new Error('invalid');
  const batch: Record<string, unknown> = {};
  for (const l of file.listings) {
    if (!l?.id || !/^\d+$/.test(l.id)) continue;
    batch[listingKey(l.id)] = { ...l, changes: l.changes ?? [], tags: l.tags ?? [], overrides: l.overrides ?? {} };
  }
  if (file.settings) batch.settings = withSettingsDefaults(file.settings);
  if (file.offers) batch.offers = file.offers;
  batch.schemaVersion = SCHEMA_VERSION;
  await area().set(batch);
  return file.listings.length;
}

export async function clearAll(): Promise<void> {
  await area().clear();
}
