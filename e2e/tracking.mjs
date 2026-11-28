// Live check of background re-checking: follow two homes (one a project
// listing), fake an older price, run "Check now" and confirm the change shows.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { liveListing } from './live.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
mkdirSync('e2e/out', { recursive: true });
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1440, height: 900 }, locale: 'nb-NO', deviceScaleFactor: Number(process.env.SCALE ?? 1) });
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const id = new URL(sw.url()).host;
const page = await ctx.newPage();
await page.goto(`chrome-extension://${id}/dashboard.html`);
// Seed two followed homes the way the content script would.
const A = await liveListing();
const B = await liveListing({ section: 'project', env: 'PROJECT' });
await page.evaluate(async ([A, B]) => {
  const mk = (id, url, price) => ({ id, kind: 'buy', url, facts: { askingPrice: price, address: 'seed ' + id, status: 'active' }, note: '', tags: ['strong'], overrides: {}, addedAt: 1, updatedAt: 1, checkedAt: 1, changes: [] });
  await chrome.storage.local.set({
    [`listing:${A}`]: mk(A, `https://www.finn.no/realestate/homes/ad.html?finnkode=${A}`, 4_200_000),
    [`listing:${B}`]: mk(B, `https://www.finn.no/realestate/project/ad.html?finnkode=${B}`, 4_700_000),
    seenAt: 0,
  });
}, [A, B]);
await page.reload();
await page.waitForTimeout(800);
const t0 = Date.now();
await page.locator('button:has-text("Sjekk nå")').click();
await page.locator('.bb-news-list li').first().waitFor({ timeout: 60000 });
console.log('round took', Date.now() - t0, 'ms');
const state = await page.evaluate(async ([A, B]) => {
  const s = await chrome.storage.local.get(null);
  return {
    last: s.lastRecheck,
    a: { price: s[`listing:${A}`].facts.askingPrice, changes: s[`listing:${A}`].changes, year: s[`listing:${A}`].facts.constructionYear },
    b: { status: s[`listing:${B}`].facts.status, changes: s[`listing:${B}`].changes.length },
    badge: await chrome.action.getBadgeText({}),
  };
}, [A, B]);
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: 'e2e/out/tracking.png' });
await page.locator('button:has-text("Merk som sett")').click();
await page.waitForTimeout(500);
console.log('badge after seen:', JSON.stringify(await page.evaluate(() => chrome.action.getBadgeText({}))));
await ctx.close();
