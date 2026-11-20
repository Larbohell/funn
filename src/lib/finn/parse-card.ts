/**
 * Reads what a search result card shows. Search pages are updated in place
 * when filters change, so we read the cards from the DOM; the page's
 * embedded JSON (when present) adds a few fields the card text lacks.
 */
import { tidyCaps } from '../format';
import type { ListingFacts, ListingKind } from '../types';
import { finnkodeFromUrl } from './url';
import { extractPageData, findKey, parseNumber } from './parse-listing';
import { parseViewingText } from '../viewings';

/** Selectors for result cards, newest Finn markup first. */
export const CARD_SELECTOR = 'article.sf-search-ad, article[class*="search-ad"], [data-testid="search-ad"]';

export function cardId(card: Element): string | undefined {
  const heading = card.querySelector('h2[id^="search-ad-"], [id^="search-ad-"]');
  const fromHeading = heading?.id.match(/search-ad-(\d+)/)?.[1];
  if (fromHeading) return fromHeading;
  const owns = card.querySelector('[aria-owns^="search-ad-"]')?.getAttribute('aria-owns');
  const fromOwns = owns?.match(/search-ad-(\d+)/)?.[1];
  if (fromOwns) return fromOwns;
  for (const a of card.querySelectorAll('a[href]')) {
    const id = finnkodeFromUrl(a.getAttribute('href')!);
    if (id) return id;
  }
  return undefined;
}

export function cardUrl(card: Element): string | undefined {
  const a = card.querySelector<HTMLAnchorElement>('h2 a[href], a.sf-search-ad-link[href], a[href*="finnkode="]');
  return a?.href;
}

export function factsFromCard(card: Element, kind: ListingKind, now = Date.now()): ListingFacts {
  const facts: ListingFacts = {};
  const title = card.querySelector('h2')?.textContent?.trim();
  if (title) facts.title = title;
  const location = card.querySelector('.sf-realestate-location, [class*="location"]')?.textContent?.trim();
  if (location) {
    const parts = location.split(',').map((s) => s.trim());
    facts.address = tidyCaps(parts.length > 1 ? parts.slice(0, -1).join(', ') : location);
    if (parts.length > 1) facts.city = parts[parts.length - 1];
  }
  const img = card.querySelector<HTMLImageElement>('img[src*="finncdn"]:not([alt*="logo" i])');
  if (img?.src) facts.imageUrl = img.src.replace(/\/dynamic\/\d+w\//, '/dynamic/default/');

  // Bold "152 m²   3 590 000 kr" row, then small print lines.
  const spans = Array.from(card.querySelectorAll('span'))
    .filter((s) => s.childElementCount === 0)
    .map((s) => (s.textContent ?? '').trim())
    .filter(Boolean);
  // Small print sits in an extra-small text block under the price row; the
  // broker name and the address are elsewhere and must not be read as facts.
  const smallPrint = new Set(
    Array.from(card.querySelectorAll('div.text-xs > span, div.text-xs span'))
      .filter((s) => s.childElementCount === 0)
      .map((s) => (s.textContent ?? '').trim()),
  );
  for (const text of spans) {
    if (facts.area == null && /^\d[\d\s\u00a0]*(-\s*\d[\d\s\u00a0]*)?\s*m²$/.test(text)) {
      facts.area = parseNumber(text);
      continue;
    }
    if (/^\d[\d\s\u00a0-]*kr$/i.test(text)) {
      const value = parseNumber(text);
      if (kind === 'rent') facts.rentMonthly ??= value;
      else facts.askingPrice ??= value;
      continue;
    }
    // Small print: "Totalpris: 3 988 340 kr ∙ Fellesutg.: 450 kr" and
    // "Selveier ∙ Rekkehus ∙ 2 soverom". Viewing pills start with "Visning".
    if (/^visning/i.test(text)) {
      // "Visning - 22. nov. kl. 13:30": no year, Norwegian time.
      const v = parseViewingText(text, now);
      if (v && !facts.viewings?.some((x) => x.start === v.start)) (facts.viewings ??= []).push(v);
      continue;
    }
    if (!smallPrint.has(text)) continue;
    for (const part of text.split('∙').map((p) => p.trim()).filter(Boolean)) {
      const lower = part.toLowerCase();
      const value = () => parseNumber(part.split(':')[1]);
      if (lower.startsWith('totalpris')) facts.totalPrice ??= value();
      else if (/^(felleskost|fellesutg)/.test(lower)) facts.sharedCostMonthly ??= value();
      else if (lower.startsWith('fellesgjeld')) facts.sharedDebt ??= value();
      else if (lower.startsWith('depositum')) facts.deposit ??= value();
      else if (/^\d+\s*soverom/.test(lower)) facts.bedrooms ??= parseNumber(part);
      else if (part.includes(':') || /\d/.test(part)) continue;
      else if (/^(selveier|eier|andel|aksje|obligasjon|eier \()/.test(lower)) facts.ownershipType ??= part;
      else if (part.length < 40) facts.propertyType ??= part;
    }
  }
  return facts;
}

/** Extra fields from the page's embedded search results, keyed by id. */
export function factsFromSearchJson(html: string, kind: ListingKind): Map<string, ListingFacts> {
  const out = new Map<string, ListingFacts>();
  const data = extractPageData(html);
  const docs = data ? findKey(data, 'docs') : undefined;
  if (!Array.isArray(docs)) return out;
  for (const d of docs) {
    const id = String(d?.ad_id ?? d?.id ?? '');
    if (!/^\d+$/.test(id)) continue;
    const amount = (v: any) => (typeof v?.amount === 'number' ? v.amount : undefined);
    const f: ListingFacts = {
      title: d.heading,
      localArea: d.local_area_name,
      propertyType: d.property_type_description,
      ownershipType: d.owner_type_description,
      bedrooms: d.number_of_bedrooms,
      area: d.area_range?.size_from ?? d.area?.size,
      lat: d.coordinates?.lat,
      lng: d.coordinates?.lon,
      imageUrl: d.image?.url,
      viewings: Array.isArray(d.viewing_times) && d.viewing_times.length ? d.viewing_times.filter((x: unknown) => typeof x === 'string').map((start: string) => ({ start })) : undefined,
      broker: d.organisation_name,
    };
    if (kind === 'buy') {
      f.askingPrice = amount(d.price_suggestion);
      f.totalPrice = amount(d.price_total);
      f.sharedCostMonthly = amount(d.price_shared_cost);
    } else {
      f.rentMonthly = amount(d.price_suggestion) ?? amount(d.price_rent) ?? amount(d.price);
      f.deposit = amount(d.price_deposit);
    }
    for (const k of Object.keys(f) as (keyof ListingFacts)[]) if (f[k] == null) delete f[k];
    out.set(id, f);
  }
  return out;
}
