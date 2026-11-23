// Nothing in the book moves sideways when you show the homes saved the other way, a tag filter,
// a view (list, viewings, map) or a tab, even when the switch makes the page
// short enough to lose its scrollbar (Lars, 2026-11-20). Production build,
// real clicks, real scrollbars (Playwright hides them by default in headless).
// Usage: node e2e/no-shift.mjs   EXT=<dir> for another build.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  viewport: { width: 1440, height: 900 },
  ignoreDefaultArgs: ['--hide-scrollbars'],
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
// 40 homes, two of them rentals, so renting is a short page with no
// scrollbar and buying a long one. A custom tag on two homes makes a short
// filtered list too.
await sw.evaluate(seedBook, [40]);
await sw.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  const patch = {};
  let n = 0;
  let r = 0;
  for (const [k, l] of Object.entries(all)) {
    if (!k.startsWith('listing:')) continue;
    if (l.kind === 'rent') patch[k] = r++ < 2 ? { ...l, rejected: undefined, note: '', facts: { ...l.facts, status: 'active' } } : { ...l, kind: 'buy' };
    if (l.kind === 'buy' && !l.rejected && l.facts.status === 'active' && n < 2) (patch[k] = { ...l, tags: ['balcony'] }), n++;
  }
  const s = all.settings ?? {};
  patch.settings = { ...s, aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, watchAsked: true, tags: [{ id: 'strong', color: 'green', builtIn: 'strong' }, { id: 'maybe', color: 'yellow', builtIn: 'maybe' }, { id: 'balcony', color: 'blue', label: 'Stor balkong' }] };
  await chrome.storage.local.set(patch);
});
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) await p.close().catch(() => {});

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

// Elements that stay on screen through a switch, keyed by what they say.
const SEL = ['.bb-wordmark', '.bb-nav a', '.bb-groups button', '.bb-views button', '.bb-search', '.bb-tf', '.bb-table thead th'];
const lefts = (sels = SEL) =>
  page.evaluate((sels) => {
    const out = {};
    for (const s of sels)
      document.querySelectorAll(s).forEach((el, i) => {
        const key = `${s}#${(el.textContent || '').replace(/\d+/g, '').trim() || i}`;
        out[key] = Math.round(el.getBoundingClientRect().left * 10) / 10;
      });
    return out;
  }, sels);
const scrollbar = () => page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
const settle = () => page.waitForTimeout(350);

async function guard(name, act, sels = SEL) {
  const before = await lefts(sels);
  const barBefore = await scrollbar();
  await act();
  await settle();
  const after = await lefts(sels);
  const barAfter = await scrollbar();
  const moved = Object.keys(before).filter((k) => k in after && Math.abs(before[k] - after[k]) > 0.5).map((k) => `${k} ${before[k]}→${after[k]}`);
  const shared = Object.keys(before).filter((k) => k in after).length;
  check(`${name}: nothing moves sideways`, shared > 0 && moved.length === 0, moved.slice(0, 4).join('; ') || `${shared} elements, scrollbar ${barBefore ? 'on' : 'off'}→${barAfter ? 'on' : 'off'}`);
  return barBefore !== barAfter;
}

await page.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await page.waitForSelector('.bb-table tbody tr');
await settle();
// Tag filters differ between buying and renting, so they're left out there.
const FURNITURE = SEL.filter((s) => s !== '.bb-tf');

let barFlipped = false;
check('no buy/rent tabs in Boliger', (await page.locator('.bb-kind').count()) === 0);
barFlipped = (await guard('buy → saved rentals', () => page.locator('[data-bb-other="show"]').click(), FURNITURE)) || barFlipped;
barFlipped = (await guard('saved rentals → buy', () => page.locator('[data-bb-other="back"]').click(), FURNITURE)) || barFlipped;
const tf = (label) => page.locator('.bb-tf', { hasText: label });
barFlipped = (await guard('tag filter Sterk kandidat', () => tf('Sterk kandidat').click(), SEL)) || barFlipped;
barFlipped = (await guard('tag filter Sterk kandidat → Stor balkong', () => tf('Stor balkong').click(), SEL)) || barFlipped;
barFlipped = (await guard('tag filter off', () => tf('Stor balkong').click(), SEL)) || barFlipped;
// The viewing view's table has its own columns (time instead of next viewing).
const NO_TABLE = FURNITURE.filter((s) => s !== '.bb-table thead th');
barFlipped = (await guard('list → viewings', () => page.locator('[data-bb-view="viewings"]').click(), NO_TABLE)) || barFlipped;
barFlipped = (await guard('viewings → map', () => page.locator('[data-bb-view="map"]').click(), FURNITURE)) || barFlipped;
check('map view sits inside Boliger', (await page.locator('.bb-homes .bb-map').count()) === 1 && (await page.locator('.bb-nav a[aria-current="page"]').innerText()) === 'Boliger');
barFlipped = (await guard('map → list', () => page.locator('[data-bb-view="list"]').click(), FURNITURE)) || barFlipped;
barFlipped = (await guard('sort by price', () => page.locator('th button', { hasText: 'Pris' }).first().click(), FURNITURE)) || barFlipped;
for (const tab of ['Sammenlign', 'Økonomi', 'Innstillinger', 'Boliger']) {
  barFlipped = (await guard(`tab ${tab}`, () => page.locator('.bb-nav a', { hasText: tab }).click(), ['.bb-wordmark', '.bb-nav a'])) || barFlipped;
}
check('the test did make the scrollbar come and go', barFlipped);
check('no page errors', errors.length === 0, errors.join(' | '));

await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
