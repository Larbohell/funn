/**
 * Local storage. Nothing leaves the browser.
 *
 * Keys:
 *   settings            Settings
 *   offers              OffersState
 *   listing:<finnkode>  TrackedListing
 *   schemaVersion       number
 *   seenAt              number  (when the user last looked at changes)
 *   lastRecheck         { at, checked, failed }
 *   opened              { [finnkode]: time }  (listings you opened, for the "seen" mark; newest 3000)
 *   relistDismissed     { [finnkode]: finnkode[] }  ("not the same home", see relisting.ts)
 *   relistConfirmed     { [finnkode]: finnkode }    (relistings confirmed by matrikkel or case number, for search cards)
 *   relistLookup        { [finnkode]: time }        (earlier homes whose IDs we read from Finn, once a week at most)
 *   relistIndex         { [address or "m:"matrikkel]: finnkode[] }  (kept by the background)
 *   agreement           AgreementDraft  (answers for the samboeravtale, see agreement/types.ts)
 */
import { browser } from 'wxt/browser';
import { DEFAULT_OFFERS, DEFAULT_SETTINGS } from './defaults';
import { countKinds, guessAim } from './aim';
import { migrateLegacyLoan } from './finance';
import { ALL_STRINGS, resolveLocale } from './i18n';
import { mergeFacts } from './tracking';
import { sanitizeAgreement, sanitizeFacts, sanitizeListing, sanitizeOffers, sanitizeSettings } from './sanitize';
import type { AgreementDraft } from './agreement/types';
import { sanitizeTravel, type TravelState } from './travel';
import type { ListingFacts, ListingKind, OffersState, Settings, TrackedListing } from './types';

export const SCHEMA_VERSION = 1;
const LISTING_PREFIX = 'listing:';
const area = () => browser.storage.local;

export const listingKey = (id: string) => `${LISTING_PREFIX}${id}`;

export function withSettingsDefaults(s: Partial<Settings> | undefined): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  if (!Array.isArray(merged.tags) || !merged.tags.length) merged.tags = DEFAULT_SETTINGS.tags;
  // 1.1.0 stored 'auto' (follow the browser); that now means Norwegian.
  if (merged.locale !== 'en') merged.locale = 'nb';
  // Re-checking Finn in the background is the user's choice: off until they
  // have answered (versions before 1.2 had it on without asking).
  if (merged.autoCheckAsked !== true) {
    merged.autoCheckAsked = false;
    merged.autoCheck = false;
  }
  return merged;
}

export async function getSettings(): Promise<Settings> {
  const r = await area().get('settings');
  return withSettingsDefaults(r.settings as Partial<Settings> | undefined);
}

// Saves run one after another, so two quick changes (say, folding the cost
// breakdown and then hiding the panel) can't read the same old settings and
// undo each other.
let settingsQueue: Promise<unknown> = Promise.resolve();

export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const run = settingsQueue.then(async () => {
    // `loan` is derived from the offers on every read; never store it.
    // Equity typed anywhere counts as the user's own number, even at the example amount.
    const given = 'equity' in patch && patch.equity != null ? { equityGiven: true } : {};
    const { loan: _derived, household: _totals, ...next } = { ...(await getSettings()), ...patch, ...given };
    await area().set({ settings: next });
    return next as Settings;
  });
  settingsQueue = run.catch(() => {});
  return run;
}

const estimateLabel = (s: Record<string, unknown> | undefined) => {
  const locale = resolveLocale(s?.locale as Settings['locale']);
  return ALL_STRINGS.myEstimate[locale === 'nb' ? 0 : 1];
};

/**
 * Moves rate, term and fee from old standalone settings into a selected loan
 * offer (see finance.ts). Safe to call on every start.
 */
export async function migrateStoredLoan(): Promise<void> {
  const r = await area().get(['settings', 'offers']);
  const raw = r.settings as Record<string, unknown> | undefined;
  const m = migrateLegacyLoan(raw, sanitizeOffers(r.offers ?? DEFAULT_OFFERS), estimateLabel(raw));
  if (m) await area().set({ settings: m.settings, offers: m.offers });
}

export async function getOffers(): Promise<OffersState> {
  const r = await area().get('offers');
  return { ...DEFAULT_OFFERS, ...((r.offers as OffersState) ?? {}) };
}

export async function saveOffers(offers: OffersState): Promise<void> {
  await area().set({ offers });
}

export async function getAgreement(): Promise<AgreementDraft> {
  return sanitizeAgreement((await area().get('agreement')).agreement);
}

let agreementQueue: Promise<unknown> = Promise.resolve();

/** Saves answers one after another, so quick edits can't undo each other. */
export function saveAgreement(patch: Partial<AgreementDraft>): Promise<AgreementDraft> {
  const run = agreementQueue.then(async () => {
    const next = sanitizeAgreement({ ...(await getAgreement()), ...patch });
    await area().set({ agreement: next });
    return next;
  });
  agreementQueue = run.catch(() => {});
  return run;
}

export async function getSeenAt(): Promise<number> {
  const r = await area().get('seenAt');
  return typeof r.seenAt === 'number' ? r.seenAt : 0;
}

export async function setSeenAt(at = Date.now()): Promise<void> {
  await area().set({ seenAt: at });
}

const OPENED_MAX = 3000;

/** Listings the user opened, by finnkode, with when. */
export async function getOpened(): Promise<Record<string, number>> {
  const r = await area().get('opened');
  return sanitizeOpened(r.opened);
}

export async function markOpened(id: string, at = Date.now()): Promise<void> {
  const cur = await getOpened();
  cur[id] = at;
  const ids = Object.keys(cur);
  if (ids.length > OPENED_MAX) {
    for (const old of ids.sort((a, b) => cur[a] - cur[b]).slice(0, ids.length - OPENED_MAX)) delete cur[old];
  }
  await area().set({ opened: cur });
}

function sanitizeOpened(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, t] of Object.entries(v)) if (/^\d{4,12}$/.test(k) && typeof t === 'number' && Number.isFinite(t)) out[k] = t;
  return out;
}

export interface LastRecheck {
  at: number;
  checked: number;
  failed: number;
}

export async function getLastRecheck(): Promise<LastRecheck | undefined> {
  const r = await area().get('lastRecheck');
  return r.lastRecheck as LastRecheck | undefined;
}

export async function setLastRecheck(v: LastRecheck): Promise<void> {
  await area().set({ lastRecheck: v });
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
    facts: sanitizeFacts(ctx.facts),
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
  const existing = await getListing(ctx.id);
  const current = existing ?? newListing(ctx);
  const next = { ...edit(current), updatedAt: Date.now() };
  await putListing(next);
  if (!existing) await settleAim();
  return next;
}

/**
 * Buying or renting not said yet: once the saved homes are all of one kind,
 * that is the answer. Mixed homes leave it to the user.
 */
export async function settleAim(): Promise<void> {
  if ((await getSettings()).aim !== 'ask') return;
  const guess = guessAim(countKinds((await getListings()).values()));
  if (guess && (await getSettings()).aim === 'ask') await saveSettings({ aim: guess });
}

/**
 * The same edit on many homes in one write (the book's bulk actions), so
 * striking a thousand homes is one storage change, not a thousand: every
 * open tab then re-renders once.
 */
export async function editListings(
  ctxs: ListingContext[],
  edit: (l: TrackedListing) => TrackedListing,
): Promise<TrackedListing[]> {
  if (!ctxs.length) return [];
  const r = await area().get(ctxs.map((c) => listingKey(c.id)));
  const now = Date.now();
  const batch: Record<string, TrackedListing> = {};
  for (const c of ctxs) {
    const current = (r[listingKey(c.id)] as TrackedListing | undefined) ?? newListing(c, now);
    batch[listingKey(c.id)] = { ...edit(current), updatedAt: now };
  }
  await area().set(batch);
  return Object.values(batch);
}

/** Puts many listings back as they were, in one write (undo for bulk actions). */
export async function putListings(listings: TrackedListing[]): Promise<void> {
  if (listings.length) await area().set(Object.fromEntries(listings.map((l) => [listingKey(l.id), l])));
}

export async function deleteListings(ids: string[]): Promise<void> {
  if (ids.length) await area().remove(ids.map(listingKey));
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
  const next = mergeFacts(current, sanitizeFacts(facts), Date.now(), complete);
  if (JSON.stringify(next) !== JSON.stringify(current)) await putListing(next);
  return next;
}

export type StoreChange = {
  settings?: Settings;
  offers?: OffersState;
  seenAt?: number;
  opened?: Record<string, number>;
  lastRecheck?: LastRecheck;
  agreement?: AgreementDraft;
  listings: Map<string, TrackedListing | undefined>;
};

/** Calls back with every change made by any tab or extension page. */
export function subscribe(cb: (change: StoreChange) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    const out: StoreChange = { listings: new Map() };
    for (const [k, c] of Object.entries(changes)) {
      if (k === 'settings') out.settings = withSettingsDefaults(c.newValue as Partial<Settings>);
      else if (k === 'seenAt') out.seenAt = c.newValue as number;
      else if (k === 'opened') out.opened = sanitizeOpened(c.newValue);
      else if (k === 'agreement') out.agreement = sanitizeAgreement(c.newValue);
      else if (k === 'lastRecheck') out.lastRecheck = c.newValue as LastRecheck;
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
  /** Travel time on/off and saved places (not the cached times). */
  travel?: TravelState;
  /** Answers for the samboeravtale. */
  agreement?: AgreementDraft;
}

export async function exportAll(appName: string): Promise<ExportFile> {
  const [settings, offers, listings, stored] = await Promise.all([getSettings(), getOffers(), getListings(), area().get(['travel', 'agreement'])]);
  return {
    app: appName,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    offers,
    listings: [...listings.values()],
    ...(stored.travel ? { travel: sanitizeTravel(stored.travel) } : {}),
    ...(stored.agreement ? { agreement: sanitizeAgreement(stored.agreement) } : {}),
  };
}

/**
 * Imports a backup. Listings in the file replace those with the same id.
 * Every value is re-checked (see sanitize.ts): a backup is just a file, and
 * anyone could have written it.
 */
export async function importAll(file: unknown): Promise<number> {
  const f = file as Partial<ExportFile> | null;
  if (!f || typeof f !== 'object' || !Array.isArray(f.listings)) throw new Error('invalid');
  const batch: Record<string, unknown> = {};
  let n = 0;
  for (const raw of f.listings) {
    const l = sanitizeListing(raw);
    if (!l) continue;
    batch[listingKey(l.id)] = l;
    n++;
  }
  // Backups from older versions carry rate, term and fee in the settings.
  const raw = f.settings && typeof f.settings === 'object' ? (f.settings as unknown as Record<string, unknown>) : undefined;
  const offers = sanitizeOffers(f.offers ?? (await getOffers()));
  const m = migrateLegacyLoan(raw, offers, estimateLabel(raw));
  if (f.settings) batch.settings = sanitizeSettings(f.settings);
  if (f.offers || m) batch.offers = sanitizeOffers(m?.offers ?? offers);
  // Saved places come along, but a file never turns travel time on: sending
  // anything to Entur needs the user's own click in this browser.
  if (f.travel) {
    const current = sanitizeTravel((await area().get('travel')).travel);
    batch.travel = { ...sanitizeTravel(f.travel), enabled: current.enabled };
  }
  if (f.agreement) batch.agreement = sanitizeAgreement(f.agreement);
  batch.schemaVersion = SCHEMA_VERSION;
  await area().set(batch);
  return n;
}

export async function clearAll(): Promise<void> {
  await area().clear();
}
