// Design review pass: every surface, in both languages and both colour schemes,
// against live finn.no. Writes to e2e/out/review/<locale>-<scheme>/.
// Usage: node e2e/review.mjs [nb|en] [light|dark]
// Finn's image CDN is often unreachable from CI sandboxes, so listing photos
// are replaced with neutral placeholders to keep screenshots readable.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const locale = process.argv[2] ?? 'nb';
const scheme = process.argv[3] ?? 'light';
const only = process.env.ONLY?.split(',');
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve(process.env.OUT ?? `e2e/out/review/${locale}-${scheme}`);
mkdirSync(out, { recursive: true });
const L = (nb, en) => (locale === 'nb' ? nb : en);

const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--lang=${locale === 'nb' ? 'nb-NO' : 'en-GB'}`],
  viewport: { width: Number(process.env.W ?? 1440), height: Number(process.env.H ?? 900) },
  deviceScaleFactor: Number(process.env.SCALE ?? 2),
  locale: locale === 'nb' ? 'nb-NO' : 'en-GB',
  colorScheme: scheme,
});

const tones = [['#c9b9a0', '#8a9a8c'], ['#b7c3c9', '#7d8b78'], ['#d6c6b0', '#a08a70'], ['#aebbb0', '#6f7f86']];
let n = 0;
await ctx.route(/finncdn\.no/, (route) => {
  const req = route.request();
  if (req.resourceType() !== 'image') return route.abort();
  const [a, b] = tones[n++ % tones.length];
  route.fulfill({
    contentType: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice"><rect width="300" height="200" fill="${a}"/><rect y="120" width="300" height="80" fill="${b}"/><path d="M90 120V80l50-34 50 34v40z" fill="#f4efe6" opacity=".8"/><rect x="128" y="92" width="22" height="28" fill="${b}"/></svg>`,
  });
});

const page = await ctx.newPage();
const ui = await closedUI(page);
page.on('pageerror', (e) => console.log('pageerror:', e.message));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const dash = (h = '') => `chrome-extension://${extId}/dashboard.html${h}`;

async function shot(name, opts = {}) {
  if (only && !only.some((o) => name.startsWith(o))) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/${name}.png`, ...opts });
  console.log('shot', name);
}
async function shotEl(name, loc, pad = 0) {
  if (only && !only.some((o) => name.startsWith(o))) return;
  await page.waitForTimeout(250);
  const b = await loc.boundingBox();
  if (!b) return console.log('no box for', name);
  const vp = page.viewportSize();
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  await page.screenshot({ path: `${out}/${name}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + pad * 2), height: Math.min(vp.height - y, b.height + pad * 2) } });
  console.log('shot', name);
}
async function cookies() {
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle"), button:has-text("Aksepter"), button[title*="Godta"]');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); return; }
  }
}
async function go(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2800);
  await cookies();
  await page.waitForTimeout(500);
}

// Set the UI language explicitly so the run doesn't depend on the browser.
await page.goto(dash('#homes'));
await page.evaluate(async (loc) => chrome.storage.local.set({ settings: { locale: loc } }), locale);
await page.reload();
await page.waitForTimeout(800);
await shot('01-dash-empty', { fullPage: true });
await page.goto(dash('#compare'));
await page.waitForTimeout(500);
await shot('02-compare-empty', { fullPage: true });
await page.goto(dash('#money'));
await page.waitForTimeout(500);
await shot('03-offers-empty', { fullPage: true });

// ---- Listing panel ----
const listing = process.env.LISTING ?? 'https://www.finn.no/realestate/homes/ad.html?finnkode=481331672';
await go(listing);
const panel = ui.loc('.bb-panel');
await shot('10-listing-page');
await shotEl('11-panel-fresh', panel);
// keyboard: Tab into the panel and show the focus ring
await ui.loc('.bb-panel .bb-tagpick .bb-mark').first().focus();
await page.keyboard.press('Tab');
await shotEl('12-panel-focus', ui.loc('.bb-panel .bb-p-sec').nth(1), 4);
await ui.loc('.bb-panel .bb-tagpick .bb-mark').first().click();
await ui.loc('.bb-panel .bb-note').click();
await page.keyboard.type(L('Fin utsikt fra stua. Spør megleren om fuktmåling i kjelleren.', 'Lovely view from the living room. Ask the agent about damp in the basement.'));
await page.waitForTimeout(900);
await shotEl('13-panel-tagged', panel);
await ui.loc('.bb-panel .bb-disclose').click();
await page.waitForTimeout(300);
await ui.loc('.bb-panel .bb-disclose').evaluate((el) => el.scrollIntoView({ block: 'start' }));
await shotEl('14-panel-ledger', panel);
await ui.loc('.bb-panel .bb-disclose').click();
await ui.loc('.bb-panel .bb-tag-add').click();
await page.waitForTimeout(200);
await page.keyboard.type(L('Nær skolen', 'Near school'));
await shotEl('15-panel-newtag', ui.loc('.bb-panel .bb-p-sec').nth(0), 4);
await page.keyboard.press('Escape');
await ui.loc('.bb-panel .bb-p-foot .bb-btn--pen').click();
await shotEl('16-panel-strikeform', panel);
await ui.loc('.bb-panel .bb-reason').nth(1).click();
await shotEl('16b-panel-reason', ui.loc('.bb-panel .bb-p-foot'));
await ui.loc('.bb-panel .bb-btn--pen-solid').click();
await page.waitForTimeout(400);
await shotEl('17-panel-struck', panel);
await shot('18-toast');
await ui.loc('.bb-panel .bb-p-struck button').click();
await ui.loc(`.bb-panel .bb-p-tools button[aria-label="${L('Skjul panelet', 'Hide the panel')}"]`).click();
await page.waitForTimeout(500);
await shot('19-ribbon');
await ui.loc('.bb-ribbon').click();
await page.waitForTimeout(300);

// ---- Search cards ----
await go('https://www.finn.no/realestate/homes/search.html');
const bars = ui.loc('.bb-card:not(.bb-card--struck)');
await bars.nth(0).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -200);
await shot('20-search-plain');
await bars.nth(1).loc(`.bb-card-tools button[aria-label="${L('Merkelapper', 'Tags')}"]`).click();
await page.waitForTimeout(300);
await shot('21-search-tagpop');
await ui.loc('.bb-pop .bb-mark').nth(1).click();
await page.keyboard.press('Escape');
await bars.nth(1).loc(`.bb-card-tools button[aria-label="${L('Notat', 'Note')}"]`).click();
await page.waitForTimeout(300);
await page.keyboard.type(L('Bratt innkjørsel', 'Steep driveway'));
await page.waitForTimeout(900);
await shot('22-search-notepop');
await page.keyboard.press('Escape');
await bars.nth(2).loc('.bb-icon-btn--pen').click();

await page.waitForTimeout(500);
await bars.nth(1).scrollIntoViewIfNeeded();
await shot('23-search-struck');
await ui.loc('.bb-card--struck button').first().click();
await page.waitForTimeout(300);
await shot('24-search-reasonpop');
await page.keyboard.press('Escape');
for (const i of [3, 4, 5, 6]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await bars.nth(i).loc(`.bb-card-tools button[aria-label="${L('Merkelapper', 'Tags')}"]`).click();
  await ui.loc('.bb-pop .bb-mark').nth(i % 2).click();
  await page.keyboard.press('Escape');
}
await bars.nth(3).scrollIntoViewIfNeeded();
await shotEl('25-card-close', page.locator('article', { has: page.locator('[data-boligbok="card"]') }).nth(3), 8);

// ---- Rentals ----
await go('https://www.finn.no/realestate/lettings/search.html');
for (const i of [0, 1, 2]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await bars.nth(i).loc(`.bb-card-tools button[aria-label="${L('Merkelapper', 'Tags')}"]`).click();
  await ui.loc('.bb-pop .bb-mark').first().click();
  await page.keyboard.press('Escape');
}
await shot('30-rent-search');
const rentHref = await page.locator('article a.sf-search-ad-link').first().getAttribute('href');
await go(new URL(rentHref, 'https://www.finn.no').href);
await shotEl('31-rent-panel', ui.loc('.bb-panel'));

// ---- Book ----
await page.goto(dash('#homes'));
// Seed a couple of tracked changes so "new since last time" shows.
await page.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('listing:'));
  const now = Date.now();
  const a = all[keys[0]], b = all[keys[1]];
  if (a?.facts.askingPrice) { a.changes.push({ at: now - 3600e3, field: 'askingPrice', from: a.facts.askingPrice + 200000, to: a.facts.askingPrice }); }
  if (b) { b.changes.push({ at: now - 7200e3, field: 'status', from: 'active', to: b.kind === 'rent' ? 'rented' : 'sold' }); b.facts.status = b.kind === 'rent' ? 'rented' : 'sold'; }
  await chrome.storage.local.set({ [keys[0]]: a, [keys[1]]: b, seenAt: 0 });
});
await page.reload();
await page.waitForTimeout(900);
await page.locator('.bb-kind button').nth(0).click();
await shot('40-dash-homes', { fullPage: true });
await page.locator('.bb-table tbody tr').first().hover();
await page.locator('.bb-table tbody .bb-tags-col .bb-cell-btn').first().click();
await shot('41-dash-tagedit');
await page.keyboard.press('Escape');
await page.mouse.click(5, 5);
const boxes = page.locator('.bb-table tbody input[type=checkbox]');
await boxes.nth(0).check();
await boxes.nth(1).check();
await boxes.nth(2).check();
await shot('42-dash-selected');
await page.locator('.bb-selbar .bb-btn--primary').click();
await page.waitForTimeout(800);
await shot('43-compare', { fullPage: true });
await page.goto(dash('#homes'));
await page.waitForTimeout(500);
await page.locator('.bb-kind button').nth(1).click();
await shot('44-dash-rent', { fullPage: true });
await page.locator('.bb-groups button').nth(2).click().catch(() => {});
await shot('45-dash-gone', { fullPage: true });
await page.goto(dash('#money'));
await page.waitForTimeout(600);
for (const [bank, rate, fee, setup] of [['DNB', '5,24', '50', '0'], ['Sbanken', '4,99', '0', '0'], ['Nordea', '5,09', '65', '2500']]) {
  const f = page.locator('.bb-offer-form input');
  await f.nth(0).fill(bank); await f.nth(1).fill(rate); await f.nth(2).fill(fee); await f.nth(3).fill(setup);
  await page.locator('.bb-offer-form button[type=submit]').click();
}
await shot('46-offers', { fullPage: true });
await page.goto(dash('#settings'));
await page.waitForTimeout(600);
await shot('47-settings', { fullPage: true });
await ctx.close();
