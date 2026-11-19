// Loads the built extension in Chromium against live finn.no and takes screenshots.
// Usage: node e2e/shot.mjs [listingUrl] [searchUrl]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const ext = resolve('.output/chrome-mv3');
const out = resolve('e2e/out');
mkdirSync(out, { recursive: true });
const listing = process.argv[2] ?? 'https://www.finn.no/realestate/homes/ad.html?finnkode=481331672';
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
const bars = page.locator('[data-boligbok="card"]');
// Tag the second card, write a note on it, strike the third.
await bars.nth(1).scrollIntoViewIfNeeded();
await bars.nth(1).locator('button[aria-label="Merkelapper"]').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/search-tagpop.png` });
await page.locator('[data-boligbok="overlay"] button.bb-mark').first().click();
await page.keyboard.press('Escape');
await bars.nth(1).locator('button[aria-label="Notat"]').click();
await page.keyboard.type('Fin utsikt, men sjekk støy fra veien');
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/search-note.png` });
await page.keyboard.press('Escape');
await bars.nth(2).locator('button[aria-label="Ikke aktuell"]').click();
await page.waitForTimeout(500);
await bars.nth(1).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, 300);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/search.png` });
await page.goto(listing, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/listing2.png` });
await ctx.close();
