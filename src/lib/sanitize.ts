/**
 * Shape checks for data we didn't write ourselves: backup files the user
 * imports, and facts read from Finn pages. Everything is rebuilt field by
 * field from known keys and types, so a hand-edited or hostile file can't
 * smuggle in odd types, huge strings, unknown keys, foreign image hosts or
 * links. Anything that doesn't fit is dropped rather than rejected, so a
 * slightly older or newer backup still imports what it can.
 */
import { EMPTY_DRAFT, type AgreementDraft, type AgreementHome, type FamilyHelp } from './agreement/types';
import { DEFAULT_OFFERS, DEFAULT_SETTINGS, DEFAULT_YEARS } from './defaults';
import { listingUrl } from './finn/url';
import { MAX_CHANGES } from './tracking';
import {
  TRACKED_FIELDS,
  type Buyer,
  type ChangeEvent,
  type ConditionFacts,
  type CostOverrides,
  type ListingFacts,
  type Photo,
  type PhotoPicks,
  type ListingStatus,
  type LoanOffer,
  type OffersState,
  type PreviousListing,
  type Settings,
  type TagColor,
  type TagDef,
  type TrackedListing,
  type Viewing,
} from './types';

type Obj = Record<string, unknown>;

const MAX_TEXT = 500;
export const MAX_NOTE = 20_000;
const MAX_TAGS = 50;
const MAX_VIEWINGS = 20;
const MAX_OFFERS = 50;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

/** A finite number within bounds, else undefined. */
function num(v: unknown, min = -1e12, max = 1e12): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
}

/**
 * A time in milliseconds since 1970. Not `num`: its default ceiling (1e12)
 * is September 2001, so every real timestamp failed it and a restored
 * backup lost when homes were added, checked, ruled out and every change.
 */
function time(v: unknown): number | undefined {
  return num(v, 0, 8.64e15);
}

/** A trimmed, length-capped string without control characters, else undefined. */
function text(v: unknown, max = MAX_TEXT): string | undefined {
  if (typeof v !== 'string') return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  return s ? s.slice(0, max) : undefined;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

/** An ISO-ish date string that Date can read. */
function isoDate(v: unknown): string | undefined {
  const s = text(v, 40);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(new Date(s).getTime()) ? s : undefined;
}

/** A finn.no listing id. */
export const isFinnkode = (v: unknown): v is string => typeof v === 'string' && /^\d{5,12}$/.test(v);

/**
 * Only Finn's own image CDN, over https. Anything else could be a tracking
 * pixel that tells a third party when the user opens their book.
 */
export function safeImageUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 1000) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return undefined;
    if (u.hostname !== 'images.finncdn.no') return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

/**
 * A safe Finn CDN image resized to one of the widths the CDN serves
 * (80w, 240w, 480w, 960w, 1280w, 1600w). Stored URLs can carry any size,
 * e.g. the 1280w form from og:image, so the size segment is always replaced.
 */
export function finnImage(v: unknown, width: 80 | 240 | 480 | 960 | 1280 | 1600): string | undefined {
  const safe = safeImageUrl(v);
  return safe?.replace(/\/dynamic\/[a-z0-9]+\//i, `/dynamic/${width}w/`);
}

/**
 * An outbound link to an estate agent's page. Any host is fine (each agent
 * has its own site), but only plain http(s), no credentials, no ports.
 * It is only ever opened by the user's own click.
 */
export function safeLinkUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 800) return undefined;
  try {
    const u = new URL(v);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.port) return undefined;
    if (!u.hostname.includes('.')) return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

const MAX_PHOTO_LIST = 200;
const MAX_FLOOR_PLANS = 8;
const MAX_PINNED = 30;
const MAX_TG_ITEMS = 30;

/** A Finn CDN photo reference in its size-neutral form. */
export function sanitizePhoto(v: unknown): Photo | undefined {
  const o = obj(v);
  const safe = safeImageUrl(o.uri);
  if (!safe) return undefined;
  const p: Photo = { uri: safe.replace(/\/dynamic\/[a-z0-9]+\//i, '/dynamic/default/') };
  const caption = text(o.caption, 300);
  if (caption) p.caption = caption;
  const w = num(o.w, 1, 20000);
  const h = num(o.h, 1, 20000);
  if (w && h) Object.assign(p, { w: Math.round(w), h: Math.round(h) });
  return p;
}

function photoList(v: unknown, max: number): Photo[] {
  if (!Array.isArray(v)) return [];
  const out: Photo[] = [];
  const seen = new Set<string>();
  for (const x of v.slice(0, MAX_PHOTO_LIST)) {
    const p = sanitizePhoto(x);
    if (!p || seen.has(p.uri)) continue;
    seen.add(p.uri);
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

function condition(v: unknown): ConditionFacts | undefined {
  if (!isObj(v)) return undefined;
  const out: ConditionFacts = {};
  const ver = num(v.v, 1, 1000);
  if (ver !== undefined) out.v = Math.round(ver);
  for (const k of ['tg3', 'tg2'] as const) {
    const n = num(v[k], 0, 999);
    if (n !== undefined) out[k] = Math.round(n);
  }
  for (const k of ['tg3Pct', 'tg2Pct'] as const) {
    const n = num(v[k], 0, 100);
    if (n !== undefined) out[k] = n;
  }
  if (Array.isArray(v.tg3Items)) {
    const items = v.tg3Items.slice(0, MAX_TG_ITEMS).map((x) => text(x, 400)).filter((x): x is string => !!x);
    if (items.length) out.tg3Items = items;
  }
  return out.tg3 !== undefined || out.tg3Pct !== undefined ? out : undefined;
}

function photoPicks(v: unknown): PhotoPicks | undefined {
  if (!isObj(v)) return undefined;
  const pinned = photoList(v.pinned, MAX_PINNED);
  const keys = new Set(pinned.map((p) => p.uri));
  const hidden = Array.isArray(v.hidden)
    ? [...new Set(v.hidden.slice(0, MAX_PHOTO_LIST).map((x) => sanitizePhoto({ uri: x })?.uri).filter((x): x is string => !!x && !keys.has(x)))]
    : [];
  const fallback = isObj(v.fallback) ? sanitizePhoto(v.fallback) : undefined;
  if (!pinned.length && !hidden.length) return undefined;
  return fallback && hidden.length ? { pinned, hidden, fallback } : { pinned, hidden };
}

const STATUSES: readonly ListingStatus[] = ['active', 'sold', 'rented', 'inactive'];
const TEXT_FACTS = [
  'title',
  'address',
  'postalCode',
  'city',
  'localArea',
  'propertyType',
  'ownershipType',
  'energyLabel',
  'broker',
  'rentIncludes',
  'availableFrom',
  'availableTo',
  'furnishing',
] as const satisfies readonly (keyof ListingFacts)[];
const NUMBER_FACTS = [
  'rooms',
  'bedrooms',
  'area',
  'plotArea',
  'floor',
  'constructionYear',
  'askingPrice',
  'totalPrice',
  'salesCosts',
  'sharedDebt',
  'sharedCostMonthly',
  'sharedAssets',
  'municipalFeesYearly',
  'estateTaxYearly',
  'rentMonthly',
  'deposit',
] as const satisfies readonly (keyof ListingFacts)[];

function viewings(v: unknown): Viewing[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Viewing[] = [];
  for (const x of v.slice(0, MAX_VIEWINGS)) {
    const start = isoDate(obj(x).start);
    if (!start) continue;
    const end = isoDate(obj(x).end);
    out.push(end ? { start, end } : { start });
  }
  return out.length ? out : undefined;
}

/** "4627-14/375;s=49", see finn/parse-listing.ts matrikkelKeys. */
const MATRIKKEL_KEY = /^\d{4}-\d{1,6}\/\d{1,6}(;[a-zA-Z]{1,12}=\d{1,6})*$/;
const CASE_NUMBER = /^[\w./-]{2,40}$/;

export function sanitizeFacts(raw: unknown): ListingFacts {
  const f = obj(raw);
  const out: Record<string, unknown> = {};
  for (const k of TEXT_FACTS) {
    const v = text(f[k]);
    if (v !== undefined) out[k] = v;
  }
  for (const k of NUMBER_FACTS) {
    const v = num(f[k]);
    if (v !== undefined) out[k] = v;
  }
  const lat = num(f.lat, -90, 90);
  const lng = num(f.lng, -180, 180);
  if (lat !== undefined && lng !== undefined) Object.assign(out, { lat, lng });
  const image = safeImageUrl(f.imageUrl);
  if (image) out.imageUrl = image;
  const vs = viewings(f.viewings);
  if (vs) out.viewings = vs;
  if (typeof f.petsAllowed === 'boolean') out.petsAllowed = f.petsAllowed;
  if (typeof f.municipalInShared === 'boolean') out.municipalInShared = f.municipalInShared;
  if (typeof f.estateTaxInShared === 'boolean') out.estateTaxInShared = f.estateTaxInShared;
  const status = oneOf(f.status, STATUSES);
  if (status) out.status = status;
  const plans = photoList(f.floorPlans, MAX_FLOOR_PLANS);
  if (plans.length) out.floorPlans = plans;
  const prospectus = safeLinkUrl(f.prospectusUrl);
  if (prospectus) out.prospectusUrl = prospectus;
  const cond = condition(f.condition);
  if (cond) out.condition = cond;
  if (Array.isArray(f.matrikkel)) {
    const keys = f.matrikkel.filter((k): k is string => typeof k === 'string' && MATRIKKEL_KEY.test(k)).slice(0, 10);
    if (keys.length) out.matrikkel = keys;
  }
  if (typeof f.caseNumber === 'string' && CASE_NUMBER.test(f.caseNumber)) out.caseNumber = f.caseNumber;
  return out as ListingFacts;
}

function changeValue(v: unknown): number | string | null | undefined {
  if (v === null) return null;
  return num(v) ?? text(v, 40);
}

function changes(v: unknown): ChangeEvent[] {
  if (!Array.isArray(v)) return [];
  const out: ChangeEvent[] = [];
  for (const x of v.slice(-MAX_CHANGES)) {
    const c = obj(x);
    const at = time(c.at);
    const field = oneOf(c.field, TRACKED_FIELDS);
    const from = changeValue(c.from);
    const to = changeValue(c.to);
    if (at === undefined || !field || from === undefined || to === undefined) continue;
    out.push({ at, field, from, to });
  }
  return out;
}

const OVERRIDE_KEYS = [
  'price',
  'sharedCostMonthly',
  'salesCosts',
  'municipalMonthly',
  'rentMonthly',
  'deposit',
] as const satisfies readonly (keyof CostOverrides)[];

function overrides(v: unknown): CostOverrides {
  const o = obj(v);
  const out: CostOverrides = {};
  for (const k of OVERRIDE_KEYS) {
    const n = num(o[k], 0);
    if (n !== undefined) out[k] = n;
  }
  return out;
}

const tagId = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : undefined);

/** A listing from a backup file, or undefined if it isn't one. */
export function sanitizeListing(raw: unknown, now = Date.now()): TrackedListing | undefined {
  const l = obj(raw);
  if (!isFinnkode(l.id)) return undefined;
  const kind = l.kind === 'rent' ? 'rent' : 'buy';
  const rejected = isObj(l.rejected)
    ? { at: time(l.rejected.at) ?? now, ...(text(l.rejected.reason) ? { reason: text(l.rejected.reason) } : {}) }
    : undefined;
  const tags = Array.isArray(l.tags) ? [...new Set(l.tags.map(tagId).filter((x): x is string => !!x))].slice(0, MAX_TAGS) : [];
  const checkedAt = time(l.checkedAt);
  const calendar = Array.isArray(l.calendar)
    ? [...new Set(l.calendar.slice(0, MAX_VIEWINGS).map(isoDate).filter((x): x is string => !!x))]
    : [];
  const photos = photoPicks(l.photos);
  const prev = previous(l.previous, now);
  return {
    id: l.id,
    kind,
    // Never trust a URL from a file: rebuild it from the id.
    url: listingUrl(l.id, typeof l.url === 'string' ? l.url : undefined),
    facts: sanitizeFacts(l.facts),
    note: typeof l.note === 'string' ? l.note.slice(0, MAX_NOTE) : '',
    tags,
    ...(rejected ? { rejected } : {}),
    overrides: overrides(l.overrides),
    ...(photos ? { photos } : {}),
    addedAt: time(l.addedAt) ?? now,
    updatedAt: time(l.updatedAt) ?? now,
    ...(checkedAt !== undefined ? { checkedAt } : {}),
    changes: changes(l.changes),
    ...(calendar.length ? { calendar } : {}),
    ...(prev ? { previous: prev } : {}),
  };
}

export const MAX_PREVIOUS = 5;

function previous(v: unknown, now: number): PreviousListing[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PreviousListing[] = [];
  for (const x of v.slice(-MAX_PREVIOUS)) {
    const p = obj(x);
    if (!isFinnkode(p.id)) continue;
    const price = num(p.price, 0);
    const status = oneOf(p.status, STATUSES);
    const rejected = isObj(p.rejected)
      ? { at: time(p.rejected.at) ?? now, ...(text(p.rejected.reason) ? { reason: text(p.rejected.reason) } : {}) }
      : undefined;
    out.push({
      id: p.id,
      addedAt: time(p.addedAt) ?? now,
      ...(price !== undefined ? { price } : {}),
      ...(status ? { status } : {}),
      ...(rejected ? { rejected } : {}),
    });
  }
  return out.length ? out : undefined;
}

const TAG_COLORS: readonly TagColor[] = ['green', 'yellow', 'blue', 'pink', 'orange', 'grey'];

function tagDefs(v: unknown): TagDef[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: TagDef[] = [];
  const seen = new Set<string>();
  for (const x of v.slice(0, MAX_TAGS)) {
    const t = obj(x);
    const id = tagId(t.id);
    const color = oneOf(t.color, TAG_COLORS);
    if (!id || !color || seen.has(id)) continue;
    seen.add(id);
    const label = text(t.label, 40);
    const builtIn = oneOf(t.builtIn, ['strong', 'maybe'] as const);
    out.push({ id, color, ...(label ? { label } : {}), ...(builtIn ? { builtIn } : {}) });
  }
  return out.length ? out : undefined;
}

function buyer(raw: unknown): Buyer {
  const b = obj(raw);
  const d = DEFAULT_SETTINGS.partner;
  return {
    name: text(b.name, 40) ?? d.name,
    equity: num(b.equity, 0) ?? d.equity,
    incomeMonthly: num(b.incomeMonthly, 0) ?? d.incomeMonthly,
    incomeYearly: num(b.incomeYearly, 0, 1_000_000_000) ?? d.incomeYearly,
  };
}

/** Settings from a backup file, every field checked and defaulted. */
export function sanitizeSettings(raw: unknown): Settings {
  const s = obj(raw);
  const d = DEFAULT_SETTINGS;
  const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  return {
    locale: s.locale === 'en' ? 'en' : 'nb',
    aim: oneOf(s.aim, ['ask', 'buy', 'rent'] as const) ?? d.aim,
    theme: oneOf(s.theme, ['system', 'light', 'dark'] as const) ?? d.theme,
    equity: num(s.equity, 0) ?? d.equity,
    incomeMonthly: num(s.incomeMonthly, 0) ?? d.incomeMonthly,
    incomeYearly: num(s.incomeYearly, 0, 1_000_000_000) ?? d.incomeYearly,
    leftMonthly: num(s.leftMonthly, 0, 10_000_000) ?? d.leftMonthly,
    budgetMonthly: num(s.budgetMonthly, 0, 10_000_000) ?? d.budgetMonthly,
    skimKeys: oneOf(s.skimKeys, ['arrows', 'jk'] as const) ?? d.skimKeys,
    keysCardOpen: bool(s.keysCardOpen, d.keysCardOpen),
    autoCheck: bool(s.autoCheck, d.autoCheck),
    autoCheckAsked: bool(s.autoCheckAsked, d.autoCheckAsked),
    panelOpen: bool(s.panelOpen, d.panelOpen),
    ledgerOpen: bool(s.ledgerOpen, d.ledgerOpen),
    monthOpen: bool(s.monthOpen, d.monthOpen),
    photoViewer: bool(s.photoViewer, d.photoViewer),
    twinPhotos: oneOf(s.twinPhotos, ['ask', 'two', 'one'] as const) ?? d.twinPhotos,
    calendarLink: oneOf(s.calendarLink, ['ics', 'google', 'outlook', 'office'] as const) ?? d.calendarLink,
    calendarAsked: bool(s.calendarAsked, d.calendarAsked),
    tags: tagDefs(s.tags) ?? d.tags,
    equityGiven: bool(s.equityGiven, d.equityGiven),
    guideDone: bool(s.guideDone, d.guideDone),
    guideOpen: bool(s.guideOpen, d.guideOpen),
    together: bool(s.together, d.together),
    myName: text(s.myName, 40) ?? d.myName,
    partner: buyer(s.partner),
    ownershipPct: num(s.ownershipPct, 0, 100) ?? d.ownershipPct,
    payBy: oneOf(s.payBy, ['ownership', 'income', 'equal'] as const) ?? d.payBy,
    rentPayBy: oneOf(s.rentPayBy, ['income', 'equal'] as const) ?? d.rentPayBy,
  };
}

/** Loan offers from a backup file. */
export function sanitizeOffers(raw: unknown): OffersState {
  const o = obj(raw);
  const offers: LoanOffer[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(o.offers) ? o.offers.slice(0, MAX_OFFERS) : []) {
    const f = obj(x);
    const id = tagId(f.id);
    const bank = text(f.bank, 80);
    const ratePct = num(f.ratePct, 0, 100);
    if (!id || !bank || ratePct === undefined || seen.has(id)) continue;
    seen.add(id);
    const note = text(f.note);
    offers.push({
      id,
      bank,
      ratePct,
      feeMonthly: num(f.feeMonthly, 0) ?? 0,
      setupFee: num(f.setupFee, 0) ?? 0,
      years: num(f.years, 1, 100) ?? DEFAULT_YEARS,
      ...(note ? { note } : {}),
    });
  }
  const selected = tagId(o.selected);
  return { amount: num(o.amount, 0) ?? DEFAULT_OFFERS.amount, offers, ...(selected && seen.has(selected) ? { selected } : {}) };
}

/** The samboeravtale answers (see agreement/types.ts), rebuilt from known fields only. */
export function sanitizeAgreement(raw: unknown): AgreementDraft {
  const s = obj(raw);
  const d = EMPTY_DRAFT;
  const str = (v: unknown, max = 80) => text(v, max) ?? '';
  const n = (v: unknown) => num(v, 0, 1e10);
  const help = (v: unknown): FamilyHelp => {
    const h = obj(v);
    return { kind: oneOf(h.kind, ['none', 'gift', 'loan'] as const) ?? 'none', amount: n(h.amount), from: str(h.from, 60) };
  };
  const h = isObj(s.home) ? s.home : undefined;
  const home: AgreementHome | undefined = h
    ? {
        id: typeof h.id === 'string' && /^\d{5,12}$/.test(h.id) ? h.id : undefined,
        source: oneOf(h.source, ['saved', 'link', 'manual'] as const) ?? 'manual',
        address: str(h.address, 120),
        postalCode: str(h.postalCode, 10),
        city: str(h.city, 60),
        tenure: oneOf(h.tenure, ['selveier', 'andel', 'aksje', 'obligasjon'] as const) ?? 'selveier',
        askingPrice: n(h.askingPrice),
        salesCosts: n(h.salesCosts),
        sharedDebt: n(h.sharedDebt),
      }
    : undefined;
  return {
    home,
    bornA: str(s.bornA, 20),
    bornB: str(s.bornB, 20),
    children: oneOf(s.children, ['none', 'yes', 'expecting'] as const) ?? d.children,
    price: n(s.price),
    salesCosts: n(s.salesCosts),
    sharedDebt: n(s.sharedDebt),
    takeover: typeof s.takeover === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.takeover) ? s.takeover : '',
    ...landNumbers(s),
    kommune: str(s.kommune, 60),
    company: str(s.company, 100),
    shareNo: str(s.shareNo, 30),
    orgNo: str(s.orgNo, 20),
    equityA: n(s.equityA),
    equityB: n(s.equityB),
    helpA: help(s.helpA),
    helpB: help(s.helpB),
    loan: n(s.loan),
    bank: str(s.bank, 60),
    loanHolder: oneOf(s.loanHolder, ['both', 'a', 'b'] as const) ?? d.loanHolder,
    ownershipPct: num(s.ownershipPct, 0, 100),
    equityFirst: typeof s.equityFirst === 'boolean' ? s.equityFirst : d.equityFirst,
    inflation: typeof s.inflation === 'boolean' ? s.inflation : d.inflation,
    payMode: oneOf(s.payMode, ['own', 'equal', 'other'] as const),
    payPct: num(s.payPct, 0, 100),
    stays: oneOf(s.stays, ['lots', 'a', 'b'] as const) ?? d.stays,
    months: num(s.months, 1, 12) ?? d.months,
    lang: oneOf(s.lang, ['nb', 'en'] as const),
  };
}

/** Gårdsnummer, bruksnummer and seksjonsnummer; an early draft kept them as one "gnr/bnr/snr" text. */
function landNumbers(s: Record<string, unknown>): { gnr: string; bnr: string; snr: string } {
  const digits = (v: unknown) => (typeof v === 'string' && /^\d{1,6}$/.test(v.trim()) ? v.trim() : '');
  const old = typeof s.matrikkel === 'string' ? s.matrikkel.trim().match(/^(\d{1,6})\/(\d{1,6})(?:\/(\d{1,6}))?$/) : null;
  if (old && !s.gnr) return { gnr: old[1], bnr: old[2], snr: old[3] ?? '' };
  return { gnr: digits(s.gnr), bnr: digits(s.bnr), snr: digits(s.snr) };
}
