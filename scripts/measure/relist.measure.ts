/**
 * Measures relisting detection on live finn.no listings.
 *
 * Reads a few search result pages, groups listings that share a street
 * address (flats in one building, and the odd home listed twice), then reads
 * each grouped listing's page, one at a time with a pause, and compares every
 * pair three ways:
 *   truth      the matrikkel numbers alone (Finn's own field), where they settle it
 *   address    the old address rules (sameHome)
 *   hard IDs   what Funn now uses (relistEvidence)
 * Writes a report to scripts/measure/out/relist-<date>.json and prints a summary.
 *
 *   npm run measure:relist            (Oslo, 10 search pages, 150 listings at most)
 *   PAGES=20 MAX=300 LOCATION=0.20061 npm run measure:relist
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { extractPageData, findKey, parseListingPage } from '../../src/lib/finn/parse-listing';
import { normalizeAddress, relistEvidence, sameHome } from '../../src/lib/relisting';
import type { ListingFacts } from '../../src/lib/types';

const LOCATION = process.env.LOCATION ?? '0.20061';
const PAGES = Number(process.env.PAGES ?? 10);
const MAX = Number(process.env.MAX ?? 150);
const PAUSE_MS = Number(process.env.PAUSE_MS ?? 1500);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string): Promise<string | undefined> {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'nb-NO' } });
  return res.ok ? res.text() : undefined;
}

it('measures relisting detection', async () => {
  // 1. Search pages: id and street address per listing.
  const cards: { id: string; address: string }[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const html = await get(`https://www.finn.no/realestate/homes/search.html?location=${LOCATION}&page=${page}`);
    const docs = html ? findKey(extractPageData(html), 'docs') : undefined;
    if (!Array.isArray(docs) || !docs.length) break;
    for (const d of docs) {
      const id = String(d?.id ?? d?.ad_id ?? '');
      const address = typeof d?.location === 'string' ? d.location.split(',')[0] : '';
      if (/^\d+$/.test(id) && address) cards.push({ id, address });
    }
    await sleep(PAUSE_MS);
  }
  const groups = new Map<string, string[]>();
  for (const c of cards) {
    const a = normalizeAddress(c.address);
    if (a) groups.set(a, [...new Set([...(groups.get(a) ?? []), c.id])]);
  }
  const grouped = [...groups.values()].filter((ids) => ids.length > 1);

  // 2. Listing pages for the grouped listings.
  const facts = new Map<string, ListingFacts>();
  for (const id of grouped.flat().slice(0, MAX)) {
    const html = await get(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`);
    if (html) facts.set(id, parseListingPage(html, 'buy', undefined, id, false).facts);
    await sleep(PAUSE_MS);
  }

  // 3. Every pair in each group.
  const truthOf = (a: ListingFacts, b: ListingFacts) =>
    relistEvidence({ ...a, caseNumber: undefined }, { ...b, caseNumber: undefined });
  const pairs: Record<string, unknown>[] = [];
  const count: Record<string, number> = {};
  const bump = (k: string) => (count[k] = (count[k] ?? 0) + 1);
  for (const ids of grouped) {
    const have = ids.filter((id) => facts.has(id));
    for (let i = 0; i < have.length; i++) {
      for (let j = i + 1; j < have.length; j++) {
        const a = facts.get(have[i])!;
        const b = facts.get(have[j])!;
        const truth = truthOf(a, b);
        const address = sameHome(a, b) ? 'same' : 'not';
        const hard = relistEvidence(a, b);
        bump(`truth=${truth} address=${address}`);
        bump(`truth=${truth} hard=${hard}`);
        pairs.push({ a: have[i], b: have[j], address: a.address, truth, addressRules: address, hard, matrikkel: [a.matrikkel, b.matrikkel], caseNumber: [a.caseNumber, b.caseNumber], broker: [a.broker, b.broker], type: [a.propertyType, b.propertyType], ownership: [a.ownershipType, b.ownershipType] });
      }
    }
  }
  const listings = [...facts.values()];
  const summary = {
    when: new Date().toISOString(),
    location: LOCATION,
    cards: cards.length,
    sameAddressGroups: grouped.length,
    listingsRead: listings.length,
    withMatrikkel: listings.filter((f) => f.matrikkel?.length).length,
    withSeksjon: listings.filter((f) => f.matrikkel?.some((k) => k.includes(';s='))).length,
    withAndelsnummer: listings.filter((f) => f.matrikkel?.some((k) => k.includes(';a='))).length,
    // A relisting of these is recognised by the matrikkel alone.
    unitSpecific: listings.filter((f) => f.matrikkel?.some((k) => /;[as]=/.test(k))).length,
    // Without a unit-specific key: the flat number in the address, or a detached house.
    withFlatNumber: listings.filter((f) => /\b[hukl]\d{4}\b/i.test(f.address ?? '')).length,
    coop: listings.filter((f) => /andel|aksje|obligasjon/i.test(f.ownershipType ?? '')).length,
    withCaseNumber: listings.filter((f) => f.caseNumber).length,
    pairs: pairs.length,
    count,
    // Address rules said "same home" where the matrikkel says different homes.
    addressFalsePositives: pairs.filter((p) => p.truth === 'different' && p.addressRules === 'same').length,
    // Same case number on homes the matrikkel says are different.
    caseNumberClashes: pairs.filter((p: any) => p.truth === 'different' && p.caseNumber[0] && p.caseNumber[0] === p.caseNumber[1]).length,
    // Hard IDs said "same home" where the matrikkel says different. Must be 0.
    hardFalsePositives: pairs.filter((p) => p.truth === 'different' && p.hard === 'same').length,
  };
  mkdirSync('scripts/measure/out', { recursive: true });
  const file = `scripts/measure/out/relist-${summary.when.slice(0, 10)}.json`;
  writeFileSync(file, JSON.stringify({ summary, pairs }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  console.log(`report: ${file}`);
});
