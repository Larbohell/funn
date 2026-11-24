// Relisted homes, matched by matrikkel or case number only (and shared-cost notes staying off), in the PRODUCTION build (closed
// shadow roots), against live finn.no, with real mouse clicks.
//
//   npm run build && node e2e/relist-costs.mjs
//
// A relisting can't be waited for, so we make one: follow a live home, then
// move it in storage to a lower, made-up finnkode marked as gone from Finn.
// To Funn that is exactly a home followed earlier and listed again.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const OUT = process.env.OUT ?? 'e2e/out';
mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 2,
  locale: 'nb-NO',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ui = await closedUI(page);

const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const listing = async (id) => (await store())[`listing:${id}`];
const set = (items) => sw.evaluate((i) => chrome.storage.local.set(i), items);
const remove = (keys) => sw.evaluate((k) => chrome.storage.local.remove(k), keys);
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
async function go(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(1200);
}
const P = (sel, o) => ui.loc(`.bb-panel ${sel}`, o);
async function shot(sel, name) {
  await ui.loc(sel).scrollIntoViewIfNeeded().catch(() => {});
  const b = await ui.loc(sel).boundingBox();
  if (b) await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: Math.min(b.height + 16, 900) } });
}

// ---------------- Shared costs ahead: switched off ----------------
// The notes read from the broker's text are switched off (src/lib/flags.ts).
// Listings whose descriptions state a rise (checked 20 Nov 2026) must show nothing.
const COST_IDS = ['476134292', '481318521', '478295210', '480749864', '481337938', '481269479'];
let costChecked = 0;
for (const id of COST_IDS) {
  await go(`https://www.finn.no/${id}`);
  if (!(await ui.loc('.bb-panel').count())) continue;
  costChecked++;
  check(`costs: no shared-cost note on ${id} while switched off`, (await P('.bb-ahead').count()) === 0);
  if (costChecked >= 2) break;
}
check('costs: a listing with such text was checked', costChecked > 0, String(costChecked));
// A selveier house whose text says nothing of the kind gets no section.
await go('https://www.finn.no/realestate/homes/search.html');
const plainHref = await page.locator('article a[href*="finnkode="]').nth(3).getAttribute('href');
const plainId = plainHref.match(/finnkode=(\d+)/)[1];
// Another live home with a lower finnkode: stands in for a neighbour saved before IDs were kept.
const otherIds = (await page.locator('article a[href*="finnkode="]').evaluateAll((as) => as.map((x) => x.getAttribute('href')))).filter((h) => h?.includes('/realestate/homes/ad.html')).map((h) => h.match(/finnkode=(\d+)/)?.[1]).filter(Boolean);
const neighbourId = otherIds.find((x) => Number(x) < Number(plainId));

// ---------------- Relisted homes: listing panel ----------------
await go(`https://www.finn.no/${plainId}`);
check('relist: panel injected', (await ui.loc('.bb-panel').count()) === 1);
check('relist: no note on a home seen for the first time', (await P('.bb-relist').count()) === 0);
await P('.bb-tagpick .bb-mark', { hasText: 'Kanskje' }).click();
const followed = await until(() => listing(plainId));
check('relist: home joins the book', !!followed);
const FAKE = String(Number(plainId) - 2_000_000);
const SEPT = new Date('2026-09-14T10:00:00Z').getTime();
const field = followed.kind === 'rent' ? 'rentMonthly' : 'askingPrice';
const earlierPrice = (followed.facts[field] ?? 4_000_000) + 200_000;
const earlier = {
  ...followed,
  id: FAKE,
  url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${FAKE}`,
  facts: { ...followed.facts, status: 'inactive', [field]: earlierPrice },
  note: 'Fin planløsning, men mørk stue.',
  tags: ['maybe'],
  rejected: { at: SEPT + 86400000, reason: 'Lite lys' },
  addedAt: SEPT,
  updatedAt: SEPT,
  checkedAt: SEPT,
  changes: [],
};
await remove([`listing:${plainId}`]);
await set({ [`listing:${FAKE}`]: earlier });
await go(`https://www.finn.no/${plainId}`);
check('relist: panel says you have seen it', await until(async () => (await P('.bb-relist-title').count()) === 1), FAKE);
const text = (await P('.bb-relist').innerText().catch(() => '')).replace(/[\s\u00a0\u202f]+/g, ' ');
check('relist: says you ruled it out, when, and why', /valgte den bort.*september/.test(text) && text.includes('Lite lys'), text.replace(/\n/g, ' | '));
check('relist: shows the price then and now', text.includes('200 000 kr lavere enn sist'));
check('relist: shows your earlier note', text.includes('Fin planløsning'));
await shot('.bb-relist', 'relist-match-nb');

await P('.bb-relist-acts .bb-btn--primary').click();
const moved = await until(async () => {
  const l = await listing(plainId);
  return l?.note === earlier.note && !(await listing(FAKE)) ? l : undefined;
});
check('relist: notes move to the new listing', !!moved);
check('relist: earlier listing kept on record', moved?.previous?.[0]?.id === FAKE && moved.previous[0].rejected?.reason === 'Lite lys');
check('relist: price change across the relisting in history', moved?.changes?.some((c) => c.from === earlierPrice));
check('relist: not ruled out again on its own', !moved?.rejected);
check('relist: tags carried over', moved?.tags?.includes('maybe'));
check('relist: panel shows the record', await until(async () => (await P('.bb-relist').innerText()).includes('Lagt ut på nytt')));
await shot('.bb-relist', 'relist-moved-nb');

await ui.loc('.bb-toast button', { hasText: 'Angre' }).click();
check('relist: undo puts both back', await until(async () => !!(await listing(FAKE)) && (await listing(plainId))?.note !== earlier.note));
check('relist: match offered again after undo', await until(async () => (await P('.bb-relist-title').count()) === 1));

await P('.bb-relist-more button', { hasText: 'Ikke samme bolig' }).click();
check('relist: "not the same home" is remembered', await until(async () => (await store()).relistDismissed?.[plainId]?.includes(FAKE)));
check('relist: and the note goes away', await until(async () => (await P('.bb-relist').count()) === 0));
await go(`https://www.finn.no/${plainId}`);
check('relist: stays away after reload', (await ui.loc('.bb-panel').count()) === 1 && (await P('.bb-relist').count()) === 0);

// ---------------- Relisted homes: hard IDs only ----------------
check('relist: the listing page carries a matrikkel number', Array.isArray(followed.facts.matrikkel) && followed.facts.matrikkel.length > 0, JSON.stringify(followed.facts.matrikkel));
check('relist: confirmed match remembered for search cards', (await store()).relistConfirmed?.[plainId] === FAKE);
await remove(['relistDismissed', 'relistConfirmed', 'relistLookup']);
// Same address, rooms and area, but another seksjon: a neighbour, never a match.
const otherUnit = (earlier.facts.matrikkel ?? []).map((k) => `${k.replace(/;s=\d+/, '')};s=9999`);
await set({ [`listing:${FAKE}`]: { ...earlier, facts: { ...earlier.facts, matrikkel: otherUnit, caseNumber: undefined } } });
await go(`https://www.finn.no/${plainId}`);
await page.waitForTimeout(2500);
check('relist: same address but another matrikkel unit is not matched', (await ui.loc('.bb-panel').count()) === 1 && (await P('.bb-relist').count()) === 0);
// Saved before we kept IDs: the address alone is not enough. Its IDs are read from Finn once
// (this made-up finnkode has no page, so none come back) and nothing is shown.
await set({ [`listing:${FAKE}`]: { ...earlier, facts: { ...earlier.facts, matrikkel: undefined, caseNumber: undefined } } });
await go(`https://www.finn.no/${plainId}`);
check('relist: an earlier home without IDs gets one lookup', await until(async () => typeof (await store()).relistLookup?.[FAKE] === 'number'));
check('relist: and the address alone shows nothing', (await P('.bb-relist').count()) === 0);
// Saved before we kept IDs, with a real Finn page: its IDs are read once and kept on the home
// (the backfill), and since they name another home, still nothing is shown.
if (neighbourId) {
  await remove([`listing:${FAKE}`, 'relistLookup', 'relistConfirmed']);
  await set({ [`listing:${neighbourId}`]: { ...earlier, id: neighbourId, url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${neighbourId}`, facts: { ...earlier.facts, matrikkel: undefined, caseNumber: undefined } } });
  await go(`https://www.finn.no/${plainId}`);
  const filled = await until(async () => (await listing(neighbourId))?.facts?.matrikkel?.length > 0, 15000);
  check('relist: an earlier home saved without IDs gets them from its Finn page', !!filled, JSON.stringify((await listing(neighbourId))?.facts?.matrikkel));
  check('relist: and with another home\'s IDs it is not matched', (await P('.bb-relist').count()) === 0 && !(await store()).relistConfirmed?.[plainId]);
  await remove([`listing:${neighbourId}`, 'relistLookup']);
} else console.log('skip backfill check: no lower finnkode on the search page');
// Back to the real earlier home for the search cards.
await set({ [`listing:${FAKE}`]: earlier });
await go(`https://www.finn.no/${plainId}`);
check('relist: matched again with its IDs', await until(async () => (await P('.bb-relist-title').count()) === 1));
await remove(['relistLookup']);

// ---------------- Relisted homes: search cards ----------------
await remove(['relistDismissed', `listing:${plainId}`]);
const host = `article:has(a[href*="finnkode=${plainId}"]) > [data-boligbok="card"]`;
// Not confirmed by a listing page: the card says nothing, even at the same address.
const confirmedBefore = (await store()).relistConfirmed;
await remove(['relistConfirmed']);
await go('https://www.finn.no/realestate/homes/search.html');
if (await ui.hosts(host)) {
  await page.waitForTimeout(1500);
  check('card: an unconfirmed match shows nothing', (await ui.loc('.bb-card-relist', { host }).count()) === 0);
}
await set({ relistConfirmed: confirmedBefore });
await go('https://www.finn.no/realestate/homes/search.html');
if (await ui.hosts(host)) {
  const line = ui.loc('.bb-card-relist', { host });
  check('card: relisting marked on the card', await until(async () => (await line.count()) === 1, 5000));
  const lt = (await line.innerText().catch(() => '')).replace(/[\s\u00a0\u202f]+/g, ' ');
  check('card: says you ruled it out before, and the price change', lt.includes('valgte bort denne i en tidligere annonse') && lt.includes('lavere'), lt);
  await line.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(300);
  const b = await line.boundingBox();
  if (b && b.y > 0) await page.screenshot({ path: `${OUT}/relist-card-nb.png`, clip: { x: Math.max(0, b.x - 40), y: Math.max(0, b.y - 360), width: 760, height: 420 } });
} else console.log(`skip card check: ${plainId} not on the first search page any more`);

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
