/**
 * Reads listing facts from a Finn listing page.
 *
 * Finn embeds the full listing as JSON in the page (the data the page was
 * rendered from). That is the most reliable source, so we read it first and
 * then fill gaps from the visible "label / value" pairs on the page. Works on
 * a live document (content script) or on fetched HTML (dashboard, and the
 * background checker planned next), where only the JSON path is used if no
 * DOMParser exists.
 */
import { tidyCaps } from '../format';
import type { ListingFacts, ListingKind, ListingStatus, Viewing } from '../types';
import { parseCondition } from './condition';
import { LISTING_TEXT_WARNINGS } from '../flags';
import { galleryFromRoute, MAX_FLOOR_PLANS, type Gallery } from './media';
import { extractLoaderData, findKey } from './stream';
import { costNotes, descriptionFromAd, sharedCostCovers } from './shared-costs';

type Json = Record<string, any>;

/** "4 990 000 kr" → 4990000, "53 m² (BRA-i)" → 53, "5" → 5. */
export function parseNumber(text: string | null | undefined): number | undefined {
  if (text == null) return undefined;
  const cleaned = String(text)
    .replace(/[    ]/g, '')
    .replace(/m²|m2|kr|,-|NOK/gi, ' ')
    .trim();
  const m = cleaned.match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0].replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

const num = (v: unknown): number | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') return parseNumber(v);
  if (v && typeof v === 'object' && 'amount' in (v as Json)) return num((v as Json).amount);
  return undefined;
};

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

export { findKey };

/** Older Finn pages assigned plain JSON to a window global. */
function extractAssignedJson(html: string, globalName: string): Json | undefined {
  const marker = `window.${globalName} = `;
  const start = html.indexOf(marker);
  if (start < 0) return undefined;
  const end = html.indexOf('</script>', start);
  if (end < 0) return undefined;
  const body = html.slice(start + marker.length, end).trim().replace(/;\s*$/, '');
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/** The data the page was rendered from, whichever way Finn embedded it. */
export function extractPageData(html: string): Json | undefined {
  const loaderData = extractLoaderData(html);
  if (loaderData) return { loaderData };
  return extractAssignedJson(html, '__remixContext');
}

function statusFrom(ad: Json, meta: Json | undefined, kind: ListingKind): ListingStatus {
  const disposed = ad.disposed === true || meta?.disposed?.value === true;
  if (disposed) {
    const label = String(ad.disposedText ?? meta?.disposed?.label ?? '').toLowerCase();
    return kind === 'rent' || label.includes('utleid') ? 'rented' : 'sold';
  }
  const mode = String(meta?.mode ?? 'PLAY').toUpperCase();
  return mode === 'PLAY' ? 'active' : 'inactive';
}

function viewingsFrom(list: unknown): Viewing[] | undefined {
  if (!Array.isArray(list) || !list.length) return undefined;
  const out: Viewing[] = [];
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const ical = (s: unknown) =>
      typeof s === 'string' && /^\d{8}T\d{6}Z$/.test(s)
        ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`
        : undefined;
    const start = ical(v.iCalendarFrom) ?? (v.dateIso && v.from ? `${v.dateIso}T${v.from}:00` : undefined);
    if (!start) continue;
    out.push({ start, end: ical(v.iCalendarTo) ?? (v.dateIso && v.to ? `${v.dateIso}T${v.to}:00` : undefined) });
  }
  return out.length ? out : undefined;
}

const CADASTRE_SHORT: Record<string, string> = { sectionNumber: 's', partOwnershipNumber: 'a', leaseNumber: 'f', leaseholdNumber: 'f', festeNumber: 'f' };

/**
 * Finn's `ad.cadastres` ([{ municipalityNumber, landNumber, titleNumber,
 * sectionNumber?, partOwnershipNumber? }]) as stable keys: "4627-14/375;s=49"
 * (seksjonsnummer) or "0301-159/232;a=23" (andelsnummer in a borettslag). Other numbers Finn
 * may add (festenummer) are kept too, so two keys only agree when every
 * number does. Entries without kommune, gnr and bnr are left out.
 */
export function matrikkelKeys(list: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out = new Set<string>();
  for (const c of list.slice(0, 10)) {
    if (!c || typeof c !== 'object') continue;
    const n = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : typeof v === 'string' && /^\d{1,6}$/.test(v) ? Number(v) : undefined);
    const kommune = n(c.municipalityNumber);
    const gnr = n(c.landNumber);
    const bnr = n(c.titleNumber);
    if (kommune === undefined || gnr === undefined || bnr === undefined) continue;
    const extra = Object.keys(c)
      .filter((k) => !['municipalityNumber', 'landNumber', 'titleNumber'].includes(k))
      .map((k) => [CADASTRE_SHORT[k] ?? k.replace(/[^a-zA-Z]/g, '').slice(0, 12), n(c[k])] as const)
      .filter(([k, v]) => k && v !== undefined && v > 0)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `;${k}=${v}`)
      .join('');
    out.add(`${String(kommune).padStart(4, '0')}-${gnr}/${bnr}${extra}`);
  }
  return out.size ? [...out] : undefined;
}

function caseNumber(v: unknown): string | undefined {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  return /^[\w./-]{2,40}$/.test(s) ? s : undefined;
}

/** Maps Finn's embedded listing object to our facts. */
export function factsFromAdJson(ad: Json, meta: Json | undefined, kind: ListingKind): ListingFacts {
  const price: Json = ad.price ?? {};
  const size: Json = ad.size ?? {};
  const loc: Json = ad.location ?? {};
  const pos: Json = loc.position ?? {};
  const firstImage = Array.isArray(ad.images) ? ad.images[0] : undefined;
  const facts: ListingFacts = {
    title: str(ad.title) ?? str(ad.heading),
    address: tidyCaps(str(loc.streetAddress)),
    postalCode: str(loc.postalCode),
    city: str(loc.postalName),
    localArea: str(ad.localAreaName),
    propertyType: str(ad.propertyType),
    ownershipType: str(ad.ownershipType),
    rooms: num(ad.rooms),
    bedrooms: num(ad.bedrooms),
    area: num(size.usableAreaI) ?? num(size.usable) ?? num(size.primary) ?? num(size.from),
    plotArea: num(ad.plot?.area),
    floor: num(ad.floor),
    constructionYear: num(ad.constructionYear),
    energyLabel: str(ad.energyLabel?.class),
    imageUrl: str(firstImage?.uri) ?? str(firstImage?.url),
    lat: num(pos.lat),
    lng: num(pos.lng) ?? num(pos.lon),
    viewings: viewingsFrom(ad.viewings),
    broker: str(ad.contact?.[0]?.company) ?? str(ad.contact?.[0]?.name),
    status: statusFrom(ad, meta, kind),
    prospectusUrl: str(ad.prospectusView),
    condition: LISTING_TEXT_WARNINGS ? parseCondition(textSections(ad)) : undefined,
    matrikkel: matrikkelKeys(ad.cadastres),
    caseNumber: caseNumber(ad.externalAdId),
  };
  if (kind === 'buy') {
    Object.assign(facts, {
      askingPrice: num(price.suggestion) ?? num(price.suggestionFrom) ?? num(price.suggestion?.from),
      totalPrice: num(price.total) ?? num(price.totalFrom),
      salesCosts: num(price.salesCostSum),
      sharedDebt: num(price.collectiveDebt) ?? num(price.jointDebt) ?? num(price.sharedDebt),
      sharedAssets: num(price.collectiveAssets),
      sharedCostMonthly: num(ad.sharedCost?.amount) ?? num(price.sharedCost),
      municipalFeesYearly: num(price.municipalFees),
      estateTaxYearly: num(price.estateTax),
    });
    // Apartments often list the yearly municipal fees although the shared costs already pay them.
    const covers = sharedCostCovers(str(ad.sharedCost?.includesUnsafe));
    if (covers.municipal !== undefined) facts.municipalInShared = covers.municipal;
    if (covers.estateTax !== undefined) facts.estateTaxInShared = covers.estateTax;
  } else {
    Object.assign(facts, {
      rentMonthly: num(price.monthly) ?? num(price.monthlyRent) ?? num(price.rent) ?? num(price.suggestion),
      deposit: num(price.deposit),
      rentIncludes: str(price.includes) ?? str(price.rentIncludes),
      availableFrom: str(ad.timespan?.from) ?? str(ad.period?.from),
      availableTo: str(ad.timespan?.to),
      furnishing: str(ad.furnishing),
      petsAllowed: typeof ad.animalsAllowed === 'boolean' ? ad.animalsAllowed : undefined,
    });
  }
  return prune(facts);
}

/** The listing's free-text sections, as HTML strings. */
function textSections(ad: Json): string[] {
  const out: string[] = [];
  for (const list of [ad.propertyInfo, ad.generalText]) {
    if (!Array.isArray(list)) continue;
    for (const s of list) {
      const html = s?.textUnsafe ?? s?.content ?? s?.text;
      if (typeof html === 'string') out.push(html);
    }
  }
  if (typeof ad.description === 'string') out.push(ad.description);
  return out;
}

function prune<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

/** Labels Finn shows next to values, mapped to our fields. Lowercased. */
const LABELS: Record<string, keyof ListingFacts> = {
  prisantydning: 'askingPrice',
  totalpris: 'totalPrice',
  omkostninger: 'salesCosts',
  fellesgjeld: 'sharedDebt',
  'felleskost/mnd.': 'sharedCostMonthly',
  felleskostnader: 'sharedCostMonthly',
  fellesformue: 'sharedAssets',
  boligtype: 'propertyType',
  eieform: 'ownershipType',
  soverom: 'bedrooms',
  rom: 'rooms',
  'internt bruksareal': 'area',
  bruksareal: 'area',
  primærrom: 'area',
  etasje: 'floor',
  byggeår: 'constructionYear',
  energimerking: 'energyLabel',
  tomteareal: 'plotArea',
  månedsleie: 'rentMonthly',
  leie: 'rentMonthly',
  depositum: 'deposit',
  'leie inkluderer': 'rentIncludes',
  inkluderer: 'rentIncludes',
  'ledig fra': 'availableFrom',
  leieperiode: 'availableFrom',
  'kommunale avg.': 'municipalFeesYearly',
  eiendomsskatt: 'estateTaxYearly',
};

const TEXT_FIELDS = new Set<keyof ListingFacts>([
  'propertyType',
  'ownershipType',
  'energyLabel',
  'rentIncludes',
  'availableFrom',
  'furnishing',
]);

/** Reads visible label/value pairs (dt/dd) from a document. */
export function factsFromDom(doc: Document): ListingFacts {
  const facts: Record<string, unknown> = {};
  doc.querySelectorAll('dt').forEach((dt) => {
    const label = dt.textContent?.trim().toLowerCase().replace(/\s+/g, ' ');
    const field = label ? LABELS[label] : undefined;
    if (!field || facts[field] !== undefined) return;
    const dd = dt.nextElementSibling;
    if (!dd || dd.tagName !== 'DD') return;
    const text = dd.textContent?.trim();
    if (!text) return;
    facts[field] = TEXT_FIELDS.has(field)
      ? field === 'energyLabel'
        ? text.split(/\s|-/)[0]
        : text
      : parseNumber(text);
  });
  // The headline price is a pair of spans, not a dt/dd.
  const headline = doc.querySelector('[data-testid="pricing-incicative-price"], [data-testid="pricing-indicative-price"]');
  if (headline && facts.askingPrice === undefined) facts.askingPrice = parseNumber(headline.lastElementChild?.textContent);
  const address = doc.querySelector('[data-testid="object-address"]')?.textContent?.trim();
  if (address) {
    const m = address.match(/^(.*?),\s*(\d{4})\s+(.+)$/);
    if (m) Object.assign(facts, { address: tidyCaps(m[1]), postalCode: m[2], city: m[3] });
    else facts.address = tidyCaps(address);
  }
  const meta = (p: string) => doc.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute('content') ?? undefined;
  facts.title = doc.querySelector('[data-testid="object-title"]')?.textContent?.trim() || meta('og:title');
  // og:image is the 1280w rendition; store the size-neutral form like the JSON path.
  facts.imageUrl = meta('og:image')?.replace(/\/dynamic\/[a-z0-9]+\//i, '/dynamic/default/');
  // A plain word near the top of the page marks a closed listing.
  const flag = Array.from(doc.querySelectorAll('span, div'))
    .slice(0, 4000)
    .find((el) => el.childElementCount === 0 && /^(solgt|inaktiv|utleid)$/i.test(el.textContent?.trim() ?? ''));
  if (flag) {
    const t = flag.textContent!.trim().toLowerCase();
    facts.status = t === 'solgt' ? 'sold' : t === 'utleid' ? 'rented' : 'inactive';
  }
  return prune(facts as ListingFacts);
}

/** The loader data of the listing route: the object that holds objectData. */
function listingRoute(data: Json | undefined): Json | undefined {
  const routes = data?.loaderData;
  if (routes && typeof routes === 'object') {
    for (const v of Object.values(routes as Json)) if (v && typeof v === 'object' && (v as Json).objectData) return v as Json;
  }
  const objectData = data ? findKey(data, 'objectData') : undefined;
  return objectData ? { objectData } : undefined;
}

export interface ListingPage {
  facts: ListingFacts;
  /** Empty when the page's embedded data could not be read. */
  gallery: Gallery;
  /** Where the home is registered (matrikkel, or the co-op and share), when the page says. */
  register?: ListingRegister;
}

/** The land-register or co-op numbers a listing page shows under "Matrikkelinformasjon". */
export interface ListingRegister {
  /** Gårdsnummer, bruksnummer and, for a flat in a sameie, seksjonsnummer. */
  gnr?: string;
  bnr?: string;
  snr?: string;
  /** Four-digit municipality number, e.g. "0301". */
  kommune?: string;
  company?: string;
  shareNo?: string;
  orgNo?: string;
}

/** Reads the first cadastre entry and the housing co-op from the ad's embedded data. */
function registerFromAd(ad: Json): ListingRegister | undefined {
  const cad = Array.isArray(ad?.cadastres) ? ad.cadastres[0] : undefined;
  const coop = ad?.housingCooperative && typeof ad.housingCooperative === 'object' ? ad.housingCooperative : undefined;
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 1e6 ? String(v) : /^\d{1,6}$/.test(String(v ?? '').trim()) ? String(v).trim() : undefined);
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim().replace(/\s+/g, ' ') : undefined);
  const r: ListingRegister = {};
  const gnr = int(cad?.landNumber);
  const bnr = int(cad?.titleNumber);
  // A leased plot (festenummer) is left out: the form has no place for it,
  // and gnr/bnr with a section number alone would describe a different unit.
  if (gnr && bnr && !int(cad?.leaseNumber)) {
    r.gnr = gnr;
    r.bnr = bnr;
    const snr = int(cad?.sectionNumber);
    if (snr) r.snr = snr;
  }
  const kommune = int(cad?.municipalityNumber);
  if (kommune && kommune.length <= 4) r.kommune = kommune.padStart(4, '0');
  const share = int(cad?.partOwnershipNumber) ?? int(cad?.shareNumber);
  if (share) r.shareNo = share;
  const name = text(coop?.name, 100);
  if (name) r.company = name;
  const org = String(coop?.organisationNumber ?? '').replace(/\s/g, '');
  if (/^\d{9}$/.test(org)) r.orgNo = org;
  return Object.keys(r).length ? r : undefined;
}

/** Combines both sources; embedded JSON wins, the DOM fills gaps. */
export function parseListing(html: string, kind: ListingKind, doc?: Document, expectedId?: string): ListingFacts {
  return parseListingPage(html, kind, doc, expectedId).facts;
}

/**
 * A new-build project page has no price of its own; its units do. Take the
 * cheapest unit for sale, as Finn's search card does, so the panel and the
 * card agree. With one unit left this is simply that home.
 */
export function factsFromUnits(summary: Json | undefined): ListingFacts {
  const units = Array.isArray(summary?.units) ? summary.units.filter((u: Json) => !u?.isSold && num(u?.content?.priceSuggestion)) : [];
  if (!units.length) return {};
  const u = units.reduce((a: Json, b: Json) => (num(b.content.priceSuggestion)! < num(a.content.priceSuggestion)! ? b : a));
  const c = u.content;
  const price = num(c.priceSuggestion)!;
  const total = num(c.totalPrice);
  return prune({
    askingPrice: price,
    totalPrice: total,
    // The summary doesn't split the rest of the total price. A small rest is
    // the purchase costs; a large one likely holds shared debt, so leave it
    // to the cost model rather than call it costs.
    salesCosts: total != null && total >= price && total - price <= price * 0.05 ? total - price : undefined,
    area: num(c.usableAreaI) ?? num(c.usableArea) ?? num(c.primaryRoomArea),
    bedrooms: num(c.bedrooms),
  } as ListingFacts);
}

/** Facts plus the photo gallery, which we show but never store whole. */
/** `withDom: false` skips reading the HTML as a document (the book page's CSP blocks Finn's inline styles and logs each one). */
export function parseListingPage(html: string, kind: ListingKind, doc?: Document, expectedId?: string, withDom = true): ListingPage {
  const data = extractPageData(html);
  let route = listingRoute(data);
  let objectData = route?.objectData;
  // After in-app navigation the embedded data still describes the first page.
  if (expectedId && objectData?.meta?.adId != null && String(objectData.meta.adId) !== expectedId) {
    objectData = undefined;
    route = undefined;
  }
  const ad = objectData?.ad;
  const gallery = galleryFromRoute(route);
  const fromJson = ad && typeof ad === 'object' ? factsFromAdJson(ad, objectData?.meta, kind) : {};
  if (gallery.floorPlans.length) fromJson.floorPlans = gallery.floorPlans.slice(0, MAX_FLOOR_PLANS);
  if (kind === 'buy' && fromJson.askingPrice == null) Object.assign(fromJson, factsFromUnits(route?.unitSummary));
  let dom: Document | undefined = doc;
  if (!dom && withDom && typeof DOMParser !== 'undefined') {
    dom = new DOMParser().parseFromString(html, 'text/html');
  }
  const fromDom = dom ? factsFromDom(dom) : {};
  const merged = { ...fromDom, ...fromJson };
  if (!merged.status) merged.status = 'active';
  if (LISTING_TEXT_WARNINGS && kind === 'buy' && ad && typeof ad === 'object') {
    const notes = costNotes(descriptionFromAd(ad));
    if (notes.length) merged.costNotes = notes;
  }
  const register = ad && typeof ad === 'object' ? registerFromAd(ad) : undefined;
  return register ? { facts: merged, gallery, register } : { facts: merged, gallery };
}

/** Serialises the live document so the same parser can read it. */
export function parseCurrentDocument(kind: ListingKind, id: string): ListingFacts {
  return parseCurrentPage(kind, id).facts;
}

export function parseCurrentPage(kind: ListingKind, id: string): ListingPage {
  const scripts = Array.from(document.scripts)
    .filter((s) => !s.src && /streamController\.enqueue|window\.__remixContext/.test(s.textContent ?? ''))
    .map((s) => s.textContent)
    .join('\n');
  return parseListingPage(scripts, kind, document, id);
}

/** True when the embedded data on this document describes listing `id`. */
export function hasEmbeddedData(html: string, id: string): boolean {
  const data = extractPageData(html);
  const meta = data ? findKey(data, 'objectData')?.meta : undefined;
  return meta?.adId != null && String(meta.adId) === id;
}
