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
import type { ListingFacts, ListingKind, ListingStatus, Viewing } from '../types';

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

/** Pulls the JSON assigned to a window global in an inline script. */
function extractAssignedJson(html: string, globalName: string): Json | undefined {
  const marker = `window.${globalName} = `;
  const start = html.indexOf(marker);
  if (start < 0) return undefined;
  const end = html.indexOf('</script>', start);
  if (end < 0) return undefined;
  const body = html.slice(start + marker.length, end).trim();
  const attempts = [body.replace(/;\s*$/, '')];
  // The assignment may be followed by other statements.
  const semi = body.indexOf('};');
  if (semi >= 0) attempts.push(body.slice(0, semi + 1));
  for (const candidate of attempts) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* try the next shape */
    }
  }
  return undefined;
}

/** Depth-first search for the first object having `key`. */
export function findKey(root: unknown, key: string, depth = 0): any {
  if (!root || typeof root !== 'object' || depth > 12) return undefined;
  if (!Array.isArray(root) && key in (root as Json)) return (root as Json)[key];
  for (const v of Object.values(root as Json)) {
    const hit = findKey(v, key, depth + 1);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export function extractPageData(html: string): Json | undefined {
  for (const name of ['__remixContext', '__reactRouterContext', '__staticRouterHydrationData']) {
    const data = extractAssignedJson(html, name);
    if (data) return data;
  }
  return undefined;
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

/** Maps Finn's embedded listing object to our facts. */
export function factsFromAdJson(ad: Json, meta: Json | undefined, kind: ListingKind): ListingFacts {
  const price: Json = ad.price ?? {};
  const size: Json = ad.size ?? {};
  const loc: Json = ad.location ?? {};
  const pos: Json = loc.position ?? {};
  const firstImage = Array.isArray(ad.images) ? ad.images[0] : undefined;
  const facts: ListingFacts = {
    title: str(ad.title) ?? str(ad.heading),
    address: str(loc.streetAddress),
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
  };
  if (kind === 'buy') {
    Object.assign(facts, {
      askingPrice: num(price.suggestion),
      totalPrice: num(price.total),
      salesCosts: num(price.salesCostSum),
      sharedDebt: num(price.collectiveDebt),
      sharedAssets: num(price.collectiveAssets),
      sharedCostMonthly: num(ad.sharedCost?.amount) ?? num(price.sharedCost),
    });
  } else {
    // Rental listings name these differently between versions; accept the
    // shapes we know of and fall back to a key search.
    Object.assign(facts, {
      rentMonthly:
        num(price.rent) ?? num(price.monthlyRent) ?? num(price.monthly) ?? num(findKey(ad, 'rent')) ?? num(price.suggestion),
      deposit: num(price.deposit) ?? num(findKey(ad, 'deposit')),
      rentIncludes: str(price.includes) ?? str(price.rentIncludes) ?? str(findKey(ad, 'rentIncludes')),
      availableFrom: str(ad.period?.from) ?? str(findKey(ad, 'availableFrom')),
    });
  }
  return prune(facts);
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
};

const TEXT_FIELDS = new Set<keyof ListingFacts>([
  'propertyType',
  'ownershipType',
  'energyLabel',
  'rentIncludes',
  'availableFrom',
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
  const address = doc.querySelector('[data-testid="object-address"]')?.textContent?.trim();
  if (address) {
    const m = address.match(/^(.*?),\s*(\d{4})\s+(.+)$/);
    if (m) Object.assign(facts, { address: m[1], postalCode: m[2], city: m[3] });
    else facts.address = address;
  }
  const meta = (p: string) => doc.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute('content') ?? undefined;
  facts.title = doc.querySelector('[data-testid="object-title"]')?.textContent?.trim() || meta('og:title');
  facts.imageUrl = meta('og:image');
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

/** Combines both sources; embedded JSON wins, the DOM fills gaps. */
export function parseListing(html: string, kind: ListingKind, doc?: Document): ListingFacts {
  const data = extractPageData(html);
  const objectData = data ? findKey(data, 'objectData') : undefined;
  const ad = objectData?.ad ?? (data ? findKey(data, 'ad') : undefined);
  const fromJson = ad && typeof ad === 'object' ? factsFromAdJson(ad, objectData?.meta, kind) : {};
  let dom: Document | undefined = doc;
  if (!dom && typeof DOMParser !== 'undefined') {
    dom = new DOMParser().parseFromString(html, 'text/html');
  }
  const fromDom = dom ? factsFromDom(dom) : {};
  const merged = { ...fromDom, ...fromJson };
  if (!merged.status) merged.status = 'active';
  return merged;
}

/** Serialises the live document so the same parser can read it. */
export function parseCurrentDocument(kind: ListingKind): ListingFacts {
  const scripts = Array.from(document.scripts)
    .filter((s) => !s.src && /window\.__(remix|reactRouter|staticRouter)/.test(s.textContent ?? ''))
    .map((s) => `<script>${s.textContent}</script>`)
    .join('\n');
  return parseListing(scripts, kind, document);
}
