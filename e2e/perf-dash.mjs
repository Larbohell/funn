// Seeds the book with N listings and times storage reads and dashboard renders.
// Usage: node e2e/perf-dash.mjs [n=500]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const N = Number(process.argv[2] ?? 500);
const ext = resolve('.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1440, height: 900 } });
// IMAGES=1 loads real photos from Finn's CDN (URLs taken from a live search page);
// IMAGES=1280 stores them in the 1280w form the DOM fallback parser yields.
const IMAGES = process.env.IMAGES;
let photos = [];
if (IMAGES) {
  const html = await (await fetch('https://www.finn.no/realestate/homes/search.html')).text();
  photos = [...new Set((html.match(/https:\/\/images\.finncdn\.no\/dynamic\/\w+\/\d{4}\/[^"\\ ]+/g) ?? [])
    .map((u) => u.replace(/\/dynamic\/\w+\//, IMAGES === '1280' ? '/dynamic/1280w/' : '/dynamic/default/')))];
  console.log(`using ${photos.length} real photos (${IMAGES === '1280' ? '1280w' : 'default'} form)`);
} else await ctx.route(/images\.finncdn\.no/, (r) => r.abort());
const img = { n: 0, kb: 0, urls: new Map() };
ctx.on('requestfinished', async (r) => {
  if (!r.url().includes('finncdn')) return;
  img.n++; img.urls.set(r.url(), (img.urls.get(r.url()) ?? 0) + 1);
  const s = await r.sizes().catch(() => null); if (s) img.kb += Math.max(0, s.responseBodySize) / 1024;
});
const imgStats = () => { const o = { imgs: img.n, imgKB: Math.round(img.kb), dup: [...img.urls.values()].filter((c) => c > 1).length }; img.n = 0; img.kb = 0; img.urls.clear(); return o; };
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const bytes = await sw.evaluate(async ([n, photos]) => {
  const b = {}; const now = Date.now();
  for (let i = 0; i < n; i++) {
    const id = String(400000000 + i);
    b['listing:' + id] = { id, kind: i % 4 ? 'buy' : 'rent', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=' + id,
      facts: { title: 'Lys og romslig leilighet med balkong og utsikt ' + i, address: 'Testveien ' + i, postalCode: '0450', city: 'Oslo', localArea: 'Sagene', propertyType: 'Leilighet', ownershipType: 'Andel', rooms: 3, bedrooms: 2, area: 60 + (i % 50), floor: 2, constructionYear: 1930, energyLabel: 'D', askingPrice: 4e6 + i * 1000, totalPrice: 4.1e6 + i * 1000, salesCosts: 12000, sharedDebt: 300000, sharedCostMonthly: 3500, rentMonthly: 15000, deposit: 45000, status: i % 11 ? 'active' : 'sold', imageUrl: photos.length ? photos[i % photos.length] : 'https://images.finncdn.no/dynamic/default/x' + i + '.jpg', broker: 'Megler AS', viewings: [{ start: new Date(now + 864e5).toISOString() }] },
      note: 'Fin utsikt, men sjekk støy fra veien. '.repeat(4), tags: i % 3 ? ['strong'] : ['maybe'], overrides: {}, addedAt: now - i * 1e6, updatedAt: now, checkedAt: now,
      changes: Array.from({ length: 4 }, (_, k) => ({ at: now - k * 864e5, field: 'askingPrice', from: 4e6 + k, to: 4e6 + k + 1 })), ...(i % 7 === 0 ? { rejected: { at: now } } : {}) };
  }
  await chrome.storage.local.set(b);
  const all = await chrome.storage.local.get(null);
  return JSON.stringify(all).length;
}, [N, photos]);
console.log(`seeded ${N} listings, ${(bytes / 1e6).toFixed(2)} MB`);
const readMs = await sw.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 5; i++) await chrome.storage.local.get(null); return (performance.now() - t) / 5; });
console.log(`storage.get(null) in worker: ${readMs.toFixed(1)} ms`);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
for (const view of ['homes', 'changes', 'offers', 'settings']) {
  const t0 = Date.now();
  await page.goto(`chrome-extension://${extId}/dashboard.html#${view}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('main, .bb-dash')?.textContent?.length > 50, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(IMAGES ? 1500 : 300);
  const lcp = await page.evaluate(() => new Promise((r) => new PerformanceObserver((l) => r(l.getEntries().at(-1)?.startTime ?? null)).observe({ type: 'largest-contentful-paint', buffered: true })).catch(() => null));
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  console.log(view, { ms: Date.now() - t0, nodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), script: +(m.ScriptDuration * 1000).toFixed(0), layout: +(m.LayoutDuration * 1000).toFixed(0), style: +(m.RecalcStyleDuration * 1000).toFixed(0), rows: await page.locator('.bb-table tbody tr').count(), lcp: lcp && Math.round(lcp), ...imgStats() });
}
// Typing in a note on homes view: latency of one edit round-trip with N listings.
await page.goto(`chrome-extension://${extId}/dashboard.html#homes`, { waitUntil: 'load' });
await page.waitForTimeout(1500);
const t = await page.evaluate(async () => {
  const t0 = performance.now();
  const k = 'listing:400000001';
  const cur = (await chrome.storage.local.get(k))[k];
  await chrome.storage.local.set({ [k]: { ...cur, note: 'changed ' + Date.now() } });
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return performance.now() - t0;
});
console.log('one edit + rerender ms', t.toFixed(1));
// Select 4 and compare
const boxes = page.locator('.bb-table tbody input[type=checkbox]');
if (await boxes.count()) { for (const i of [0, 1, 2, 3]) await boxes.nth(i).check(); const ms = await page.evaluate(() => new Promise((res) => { const t0 = performance.now(); document.querySelector('.bb-selbar .bb-btn--primary').click(); const tick = () => (document.querySelector('.bb-homes') ? requestAnimationFrame(tick) : requestAnimationFrame(() => res(performance.now() - t0))); tick(); })); console.log('compare open ms', ms.toFixed(1)); await page.waitForTimeout(1500); console.log('compare images', imgStats()); }
if (IMAGES) {
  await page.goto(`chrome-extension://${extId}/dashboard.html#homes`, { waitUntil: 'load' });
  await page.waitForTimeout(1500); imgStats();
  for (let y = 0; y < 40; y++) { await page.mouse.wheel(0, 1000); await page.waitForTimeout(100); }
  await page.waitForTimeout(1500);
  console.log('homes scrolled to bottom', imgStats());
}
await ctx.close();
