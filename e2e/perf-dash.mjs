// Seeds the book with N listings and times storage reads and dashboard renders.
// Usage: node e2e/perf-dash.mjs [n=500]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const N = Number(process.argv[2] ?? 500);
const ext = resolve('.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1440, height: 900 } });
await ctx.route(/images\.finncdn\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const bytes = await sw.evaluate(async (n) => {
  const b = {}; const now = Date.now();
  for (let i = 0; i < n; i++) {
    const id = String(400000000 + i);
    b['listing:' + id] = { id, kind: i % 4 ? 'buy' : 'rent', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=' + id,
      facts: { title: 'Lys og romslig leilighet med balkong og utsikt ' + i, address: 'Testveien ' + i, postalCode: '0450', city: 'Oslo', localArea: 'Sagene', propertyType: 'Leilighet', ownershipType: 'Andel', rooms: 3, bedrooms: 2, area: 60 + (i % 50), floor: 2, constructionYear: 1930, energyLabel: 'D', askingPrice: 4e6 + i * 1000, totalPrice: 4.1e6 + i * 1000, salesCosts: 12000, sharedDebt: 300000, sharedCostMonthly: 3500, rentMonthly: 15000, deposit: 45000, status: i % 11 ? 'active' : 'sold', imageUrl: 'https://images.finncdn.no/dynamic/default/x' + i + '.jpg', broker: 'Megler AS', viewings: [{ start: new Date(now + 864e5).toISOString() }] },
      note: 'Fin utsikt, men sjekk støy fra veien. '.repeat(4), tags: i % 3 ? ['strong'] : ['maybe'], overrides: {}, addedAt: now - i * 1e6, updatedAt: now, checkedAt: now,
      changes: Array.from({ length: 4 }, (_, k) => ({ at: now - k * 864e5, field: 'askingPrice', from: 4e6 + k, to: 4e6 + k + 1 })), ...(i % 7 === 0 ? { rejected: { at: now } } : {}) };
  }
  await chrome.storage.local.set(b);
  const all = await chrome.storage.local.get(null);
  return JSON.stringify(all).length;
}, N);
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
  await page.waitForTimeout(300);
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  console.log(view, { ms: Date.now() - t0, nodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), script: +(m.ScriptDuration * 1000).toFixed(0), layout: +(m.LayoutDuration * 1000).toFixed(0), style: +(m.RecalcStyleDuration * 1000).toFixed(0), rows: await page.locator('.bb-table tbody tr').count() });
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
if (await boxes.count()) { for (const i of [0, 1, 2, 3]) await boxes.nth(i).check(); const ms = await page.evaluate(() => new Promise((res) => { const t0 = performance.now(); document.querySelector('.bb-selbar .bb-btn--primary').click(); const tick = () => (document.querySelector('.bb-homes') ? requestAnimationFrame(tick) : requestAnimationFrame(() => res(performance.now() - t0))); tick(); })); console.log('compare open ms', ms.toFixed(1)); }
await ctx.close();
