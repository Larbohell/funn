// Performance harness: loads live finn.no pages with and without the built
// extension and reports CDP metrics, layout shift, long tasks and time until
// Boligbok's UI is on screen. Optionally seeds the book with N listings.
// Usage: node e2e/perf.mjs [runs=3] [seed=0]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const RUNS = Number(process.argv[2] ?? 3);
const SEED = Number(process.argv[3] ?? 0);
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ONLY = process.env.ONLY;
const ALL_PAGES = {
  search: 'https://www.finn.no/realestate/homes/search.html',
  listing: `https://www.finn.no/realestate/homes/ad.html?finnkode=${process.env.LISTING ?? '472791642'}`,
  front: 'https://www.finn.no/',
  realestate: 'https://www.finn.no/realestate/',
};
const PAGES = ONLY ? { [ONLY]: ALL_PAGES[ONLY] } : ALL_PAGES;

const observe = () => {
  window.__perf = { cls: 0, longTasks: 0, longTaskMs: 0, mutations: 0, lcp: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__perf.longTasks++; window.__perf.longTaskMs += e.duration; } }).observe({ type: 'longtask', buffered: true });
};

async function launch(withExt) {
  const args = ['--lang=nb-NO'];
  if (withExt) args.push(`--disable-extensions-except=${ext}`, `--load-extension=${ext}`);
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args, viewport: { width: 1440, height: 900 }, locale: 'nb-NO' });
  await ctx.addInitScript(observe);
  // Accept Finn's cookie banner once so it doesn't skew the runs.
  await ctx.addCookies([]);
  let sw;
  if (withExt) sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  return { ctx, sw };
}

async function seed(sw, n) {
  const ids = await sw.evaluate(async (n) => {
    const batch = {};
    const now = Date.now();
    const ids = [];
    for (let i = 0; i < n; i++) {
      const id = String(400000000 + i);
      ids.push(id);
      batch[`listing:${id}`] = {
        id, kind: i % 4 ? 'buy' : 'rent', url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`,
        facts: { title: 'Lys og romslig leilighet med balkong ' + i, address: `Testveien ${i}`, postalCode: '0450', city: 'Oslo', propertyType: 'Leilighet', rooms: 3, bedrooms: 2, area: 60 + (i % 50), askingPrice: 4000000 + i * 1000, totalPrice: 4100000 + i * 1000, sharedCostMonthly: 3500, rentMonthly: 15000, status: 'active', imageUrl: 'https://images.finncdn.no/x.jpg' },
        note: 'Notat '.repeat(20), tags: i % 3 ? ['strong'] : [], overrides: {}, addedAt: now - i * 1e6, updatedAt: now, checkedAt: now,
        changes: Array.from({ length: 5 }, (_, k) => ({ at: now - k * 864e5, field: 'askingPrice', from: 4e6 + k, to: 4e6 + k + 1 })),
        ...(i % 7 === 0 ? { rejected: { at: now } } : {}),
      };
    }
    await chrome.storage.local.set(batch);
    return ids.length;
  }, n);
  return ids;
}

async function measure(ctx, url, withExt) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  // Count image traffic (finncdn) so image-heavy pages are measured honestly.
  const img = { n: 0, kb: 0, failed: 0, urls: new Map() };
  page.on('requestfinished', async (r) => {
    if (r.resourceType() !== 'image') return;
    img.n++; img.urls.set(r.url(), (img.urls.get(r.url()) ?? 0) + 1);
    const s = await r.sizes().catch(() => null); if (s) img.kb += Math.max(0, s.responseBodySize) / 1024;
  });
  page.on('requestfailed', (r) => { if (r.resourceType() === 'image') img.failed++; });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  const loadMs = Date.now() - t0;
  let uiMs = null;
  if (withExt) {
    await page.waitForSelector('[data-boligbok="card"], [data-boligbok="panel"]', { state: 'attached', timeout: 15000 }).catch(() => {});
    uiMs = Date.now() - t0;
  }
  await page.waitForTimeout(4000); // settle: idle callbacks, fetches
  // Scroll through the page like a user to exercise observers.
  for (let y = 0; y < 12; y++) { await page.mouse.wheel(0, 800); await page.waitForTimeout(120); }
  await page.waitForTimeout(1000);
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  const p = await page.evaluate(() => ({ ...window.__perf, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null, dcl: performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart, bars: document.querySelectorAll('[data-boligbok="card"]').length }));
  await page.close();
  const dupImgs = [...img.urls.values()].filter((c) => c > 1).length;
  return { loadMs, imgs: img.n, imgKB: img.kb, imgFailed: img.failed, dupImgs, uiMs, script: m.ScriptDuration * 1000, layout: m.LayoutDuration * 1000, style: m.RecalcStyleDuration * 1000, task: m.TaskDuration * 1000, heapMB: m.JSHeapUsedSize / 1e6, nodes: m.Nodes, layouts: m.LayoutCount, styles: m.RecalcStyleCount, ...p };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
function summarize(rows) {
  const keys = Object.keys(rows[0]).filter((k) => typeof rows[0][k] === 'number');
  return Object.fromEntries(keys.map((k) => [k, +median(rows.map((r) => r[k])).toFixed(k === 'cls' ? 4 : 1)]));
}

const results = {};
for (const withExt of [false, true]) {
  const { ctx, sw } = await launch(withExt);
  if (withExt && SEED) console.error('seeded', await seed(sw, SEED));
  // Warm up (cookie banner, caches).
  const warm = await ctx.newPage(); await warm.goto(PAGES.search, { waitUntil: 'load' }).catch(() => {});
  for (const f of warm.frames()) { const b = f.locator('button:has-text("Godta alle")'); if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; } }
  await warm.close();
  for (const [name, url] of Object.entries(PAGES)) {
    const rows = [];
    for (let i = 0; i < RUNS; i++) rows.push(await measure(ctx, url, withExt));
    results[`${name}:${withExt ? 'ext' : 'base'}`] = summarize(rows);
  }
  await ctx.close();
}
console.log(JSON.stringify(results, null, 1));
