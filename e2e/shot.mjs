// Loads the built extension in Chromium against live finn.no and takes screenshots.
// Usage: node e2e/shot.mjs [listingUrl] [searchUrl]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { adUrl, liveListing } from './live.mjs';

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out');
mkdirSync(out, { recursive: true });
const listing = process.argv[2] ?? adUrl(await liveListing());
const search = process.argv[3] ?? 'https://www.finn.no/realestate/homes/search.html';
const scale = Number(process.env.SCALE ?? 1);

const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: scale,
  locale: 'nb-NO',
});
const page = await ctx.newPage();
page.on('console', (m) => /boligbok|chrome-extension/i.test(m.text() + (m.location()?.url ?? '')) && console.log('console:', m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));

async function dismissCookies() {
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle"), button:has-text("Aksepter"), button[title*="Godta"]');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); return; }
  }
}

await page.goto(listing, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await dismissCookies();
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/listing.png` });
console.log('panel present:', await page.locator('[data-boligbok="panel"]').count());

await page.goto(search, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await dismissCookies();
await page.waitForTimeout(800);
console.log('card bars:', await page.locator('[data-boligbok="card"]').count());
const ui = await closedUI(page);
const bars = { nth: (i) => ui.loc('.bb-card', { host: '[data-boligbok="card"]', hostIndex: i }) };
// Tag the second card, write a note on it, strike the third.
await bars.nth(1).scrollIntoViewIfNeeded();
await bars.nth(1).loc('button[aria-label="Merkelapper"]').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/search-tagpop.png` });
await ui.loc('.bb-pop button.bb-mark').first().click();
await page.keyboard.press('Escape');
await bars.nth(1).loc('button[aria-label="Notat"]').click();
await page.waitForTimeout(300);
await page.waitForTimeout(150);
await page.keyboard.type('Fin utsikt, men sjekk støy fra veien');
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/search-note.png` });
await page.keyboard.press('Escape');
await bars.nth(2).loc('button[aria-label="Velg bort"]').click();
await page.waitForTimeout(500);
await bars.nth(1).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, 300);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/search.png` });
await page.goto(listing, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/listing2.png` });

// Tag a few more homes so the book has something in it.
await page.goto(search, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
for (const i of [3, 4, 5]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await bars.nth(i).loc('button[aria-label="Merkelapper"]').click();
  await ui.loc('.bb-pop button.bb-mark').nth(i % 2).click();
  await page.keyboard.press('Escape');
}

// A rental: listing panel and a tagged card.
const rentSearch = 'https://www.finn.no/realestate/lettings/search.html';
await page.goto(rentSearch, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
for (const i of [0, 1, 2]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await bars.nth(i).loc('button[aria-label="Merkelapper"]').click();
  await ui.loc('.bb-pop button.bb-mark').first().click();
  await page.keyboard.press('Escape');
}
await page.screenshot({ path: `${out}/rent-search.png` });
const rentHref = await page.locator('article a.sf-search-ad-link').first().getAttribute('href');
await page.goto(new URL(rentHref, 'https://www.finn.no').href, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/rent-listing.png` });

// The book.
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await page.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await page.waitForTimeout(1200);
await page.locator('.bb-kind button').nth(1).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/dash-rent.png`, fullPage: true });
await page.locator('.bb-kind button').nth(0).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/dash-homes.png`, fullPage: true });
const boxes = page.locator('.bb-table tbody input[type=checkbox]');
await boxes.nth(0).check();
await boxes.nth(1).check();
await boxes.nth(2).check();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/dash-selected.png` });
await page.locator('.bb-selbar .bb-btn--primary').click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/dash-compare.png`, fullPage: true });
await page.goto(`chrome-extension://${extId}/dashboard.html#money`);
await page.waitForTimeout(600);
for (const [bank, rate, fee, setup] of [['DNB', '5,24', '50', '0'], ['Sbanken', '4,99', '0', '0'], ['Nordea', '5,09', '65', '2500']]) {
  const f = page.locator('.bb-offer-form input');
  await f.nth(0).fill(bank); await f.nth(2).fill(rate); await f.nth(3).fill(fee); await f.nth(4).fill(setup);
  await page.locator('.bb-offer-form button[type=submit]').click();
}
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/dash-offers.png`, fullPage: true });
await page.goto(`chrome-extension://${extId}/dashboard.html#settings`);
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/dash-settings.png`, fullPage: true });
await ctx.close();
