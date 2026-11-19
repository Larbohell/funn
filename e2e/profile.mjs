// CPU-profiles Boligbok's content script on a live Finn page.
// Usage: node e2e/profile.mjs [url] [seed=0]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'https://www.finn.no/realestate/homes/search.html';
const SEED = Number(process.argv[3] ?? 0);
const ext = resolve('.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1440, height: 900 } });
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
if (SEED) await sw.evaluate(async (n) => { const b = {}; const now = Date.now(); for (let i = 0; i < n; i++) { const id = String(400000000 + i); b['listing:' + id] = { id, kind: 'buy', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=' + id, facts: { title: 'T' + i, askingPrice: 4e6, status: 'active' }, note: 'x'.repeat(200), tags: ['strong'], overrides: {}, addedAt: now, updatedAt: now, checkedAt: now, changes: [] }; } await chrome.storage.local.set(b); }, SEED);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
await cdp.send('Profiler.start');
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(4000);
for (let y = 0; y < 12; y++) { await page.mouse.wheel(0, 800); await page.waitForTimeout(120); }
await page.waitForTimeout(1000);
const { profile } = await cdp.send('Profiler.stop');
const dt = new Map();
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const counts = new Map();
profile.samples.forEach((s, i) => counts.set(s, (counts.get(s) ?? 0) + (profile.timeDeltas[i] ?? 0)));
const fnTime = new Map();
let extTotal = 0;
for (const [id, us] of counts) {
  const n = byId.get(id); const cf = n.callFrame;
  if (cf.url.startsWith('chrome-extension://')) { extTotal += us; const k = `${cf.functionName || '(anon)'}:${cf.lineNumber}`; fnTime.set(k, (fnTime.get(k) ?? 0) + us); }
}
console.log('extension self time ms:', (extTotal / 1000).toFixed(1));
console.log([...fnTime].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${(v / 1000).toFixed(1)}ms ${k}`).join('\n'));
await ctx.close();
