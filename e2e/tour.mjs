// Whole-product tour for design, copy and accessibility review: seeds a
// realistic household (one loan offer, income, budget), then screenshots every
// surface on live finn.no and every tab of the book, and runs axe on each book
// view. Production build, real clicks.
// Usage: node e2e/tour.mjs [nb|en] [light|dark]   (OUT=dir, ONLY=prefix,...)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { fakeFinn } from './fake-homes.mjs';
import { composeStore, findPhotos } from './ai-marks.mjs';
import { adUrl, liveListing } from './live.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const locale = process.argv[2] ?? 'nb';
const scheme = process.argv[3] ?? 'light';
const only = process.env.ONLY?.split(',');
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve(process.env.OUT ?? `e2e/out/tour/${locale}-${scheme}`);
mkdirSync(out, { recursive: true });
const L = (nb, en) => (locale === 'nb' ? nb : en);
let axeSrc = null;
try {
  axeSrc = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
} catch {
  console.log('axe-core not installed (npm i --no-save axe-core); skipping axe');
}

const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--lang=${locale === 'nb' ? 'nb-NO' : 'en-GB'}`],
  viewport: { width: Number(process.env.W ?? 1440), height: Number(process.env.H ?? 900) },
  deviceScaleFactor: Number(process.env.SCALE ?? 1),
  locale: locale === 'nb' ? 'nb-NO' : 'en-GB',
  timezoneId: 'Europe/Oslo',
  colorScheme: scheme,
});

// STORE=1 (store screenshots): made-up homes with our own AI-generated photos
// on Finn's real pages (e2e/fake-homes.mjs), the KI mark on every photo, and
// the seven store shots written to store/screenshots/<locale>/.
const STORE = !!process.env.STORE;
if (STORE) process.env.PLACEHOLDERS ||= '1';
const fake = STORE ? await fakeFinn(ctx, { photos: process.env.PHOTOS ?? 'store/listing-images', log: process.env.VERBOSE ? console.log : undefined }) : null;
const storeOut = resolve(process.env.STORE_OUT ?? `store/screenshots/${locale}`);
if (STORE) mkdirSync(storeOut, { recursive: true });
// Lars's pick and order for the stores (2026-11-23).
const STORE_SHOTS = { '16-search-struck': '1-search', '20-listing': '2-listing', '40-homes': '3-book', '43-compare': '4-compare', '46-money': '5-finances' };
const leaksFound = [];

// PLACEHOLDERS=1: Finn's and the agents' photos and logos are not ours to
// publish, so draw neutral placeholders instead.
if (process.env.PLACEHOLDERS && !STORE) {
  const tones = [['#c9b9a0', '#8a9a8c'], ['#b7c3c9', '#7d8b78'], ['#d6c6b0', '#a08a70'], ['#aebbb0', '#6f7f86']];
  let n = 0;
  await ctx.route(/finncdn\.no/, (route) => {
    if (route.request().resourceType() !== 'image') return route.continue();
    const [a, b] = tones[n++ % tones.length];
    route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice"><rect width="300" height="200" fill="${a}"/><rect y="120" width="300" height="80" fill="${b}"/><path d="M90 120V80l50-34 50 34v40z" fill="#f4efe6" opacity=".8"/><rect x="128" y="92" width="22" height="28" fill="${b}"/></svg>`,
    });
  });
}

// Store screenshots leave Finn's ads out of the picture (only in this
// harness; the extension itself never hides Finn's ads).
if (process.env.PLACEHOLDERS) {
  await ctx.addInitScript(() => {
    if (location.host !== 'www.finn.no') return;
    const css = 'advt-component, iframe[id^="google_ads_iframe"], .banners__sticky-container { visibility: hidden !important; }';
    const add = () => document.head?.append(Object.assign(document.createElement('style'), { textContent: css }));
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  });
}

const page = await ctx.newPage();
const ui = await closedUI(page);
page.on('pageerror', (e) => !/#418/.test(e.message) && console.log('pageerror:', e.message));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const dash = (h = '') => `chrome-extension://${extId}/dashboard.html${h}`;
await page.waitForTimeout(800);
for (const p of ctx.pages()) if (p !== page) await p.close();

const want = (name) => !only || only.some((o) => name.startsWith(o));
async function shot(name, opts = {}) {
  if (!want(name)) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}.png`, ...opts });
  console.log('shot', name);
  if (fake) {
    const leaks = fake.leaks(await pageText());
    if (leaks.length) { leaksFound.push({ name, leaks }); console.log('LEAK in', name, leaks); }
  }
  if (fake && STORE_SHOTS[name]) {
    const boxes = await findPhotos(page, fake.aiKeys, { fullPage: !!opts.fullPage });
    const vp = page.viewportSize();
    await composeStore(ctx, { pngPath: `${out}/${name}.png`, outPath: `${storeOut}/${STORE_SHOTS[name]}.png`, boxes, scale: Number(process.env.SCALE ?? 1), frame: { w: vp.width, h: vp.width / 1.6 } });
    console.log('store', STORE_SHOTS[name], `(${boxes.length} marked)`);
  }
}
/** All text and attribute values on the page, closed shadow roots included. */
async function pageText() {
  const cdp = await ctx.newCDPSession(page);
  try {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const parts = [];
    const walk = (n) => {
      if (n.nodeValue) parts.push(n.nodeValue);
      if (n.attributes) parts.push(...n.attributes);
      for (const c of n.children ?? []) walk(c);
      for (const s of n.shadowRoots ?? []) walk(s);
      if (n.contentDocument) walk(n.contentDocument);
    };
    walk(root);
    return parts.join('\n');
  } finally { await cdp.detach().catch(() => {}); }
}
async function shotEl(name, loc, pad = 0) {
  if (!want(name)) return;
  await page.waitForTimeout(300);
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
  await page.waitForTimeout(600);
}
const axeReport = [];
async function axe(name) {
  if (!axeSrc || !want(name)) return;
  await page.evaluate(axeSrc).catch((e) => console.log('axe inject', e.message));
  const res = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 3).join(' ')) }));
  }).catch((e) => [{ id: 'axe-error', help: String(e) }]);
  axeReport.push({ view: name, violations: res });
  console.log('axe', name, res.length ? res.map((v) => `${v.id}(${v.nodes?.length ?? 0})`).join(', ') : 'clean');
}

// ---- Seed a household ----
await page.goto(dash('#homes'));
// Store shots: the one-time "keep an eye on prices?" question is answered up
// front, so no toast sits at the bottom of the search shot.
await page.evaluate(async ([loc, theme, store]) => {
  await chrome.storage.local.set({
    // Store shots: a couple buying together whose numbers fit most of the
    // homes shown, so the hero shots read as a normal hunt, not a warning.
    settings: store
      ? { locale: loc, theme, guideDone: true, autoCheck: true, autoCheckAsked: true, twinPhotos: 'two', calendarAsked: true, aim: 'buy', together: true, myName: 'Ingrid', partner: { name: 'Jonas', equity: 1300000, incomeMonthly: 54000 }, equity: 1400000, equityGiven: true, incomeMonthly: 58000, leftMonthly: 30000, monthOpen: true }
      : { locale: loc, theme, equity: 900000, incomeMonthly: 52000, budgetMonthly: 26000, guideDone: true },
    offers: { amount: store ? 11000000 : 0, offers: [{ id: 'o1', bank: 'DNB', ratePct: 5.24, feeMonthly: 50, setupFee: 0, years: 30 }, { id: 'o2', bank: 'Sbanken', ratePct: 5.09, feeMonthly: 0, setupFee: 2500, years: 30 }], selected: 'o1' },
  });
}, [locale, process.env.THEME ?? 'system', STORE]);
await page.reload();
await page.waitForTimeout(600);
await shot('01-book-empty', { fullPage: true });

// ---- Search cards (buy, Oslo: viewings, fit marks, costs) ----
await go('https://www.finn.no/realestate/homes/search.html?location=0.20061');
const bars = ui.loc('.bb-card:not(.bb-card--struck)');
const TAGBTN = `.bb-card-tools button[aria-label="${L('Merkelapper', 'Tags')}"]`;
const NOTEBTN = `.bb-card-tools button[aria-label="${L('Notat', 'Note')}"]`;
await page.waitForTimeout(800);
await bars.nth(1).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -150);
await shot('10-search');
// Follow a few homes with tags so the book fills up.
const hrefs = [];
// Store shots: three flats from here, the houses come from their own pages below.
for (const i of STORE ? [1, 2, 3] : [1, 2, 3, 4]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await bars.nth(i).loc(TAGBTN).click();
  await page.waitForTimeout(300);
  if (i === 1) await shot('11-search-tagpop');
  await ui.loc('.bb-pop .bb-mark').nth(i % 2).click().catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}
await bars.nth(2).scrollIntoViewIfNeeded();
await bars.nth(2).loc(NOTEBTN).click();
await page.waitForTimeout(400);
await page.keyboard.type(L('Bratt innkjørsel, men flott hage', 'Steep driveway, lovely garden'));
await page.waitForTimeout(900);
await shot('12-search-notepop');
await page.keyboard.press('Escape');
// Fit marks / limit lines on cards, if any.
const limit = ui.loc('.bb-card-limit');
if (await limit.count()) { await limit.first().scrollIntoViewIfNeeded(); await page.mouse.wheel(0, -250); await shot('13-search-fitmark'); }
const over = ui.loc('.bb-card-cost--over');
if (await over.count()) { await over.first().scrollIntoViewIfNeeded(); await page.mouse.wheel(0, -250); await shot('14-search-overbudget'); }
const pick = ui.loc('[data-bb-cal="pick"]');
if (await pick.count()) { await pick.first().scrollIntoViewIfNeeded(); await pick.first().click(); await page.waitForTimeout(400); await shot('15-search-calpick'); await page.keyboard.press('Escape'); }
// Narrow windows (store screenshots at 1280) may have fewer cards loaded.
const strikeAt = Math.min(5, (await bars.count()) - 1);
// Cards still settling can move under the pointer; try again, and come back
// if the click landed on a card's link instead.
for (let t = 0; t < 3; t++) {
  await bars.nth(strikeAt).scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await bars.nth(strikeAt).loc('.bb-icon-btn--pen').click();
  await page.waitForTimeout(500);
  if (await ui.loc('.bb-card--struck').count()) break;
  console.log('NOTE: strike missed, trying again');
  if (!page.url().includes('search.html')) { await page.goBack(); await page.waitForTimeout(3000); }
}
await ui.loc('.bb-card--struck').first().scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -300);
// Store shots: let the "you ruled it out" toast go, and show the quick look
// of the home above the struck one.
if (STORE) {
  await page.waitForTimeout(6800);
  await bars.nth(strikeAt - 1).loc('[data-bb-peek-btn]').click();
  const peek = ui.loc('.bb-panel--peek', { host: '[data-boligbok="overlay"]' });
  const read = ui.loc('button.bb-btn', { host: '[data-boligbok="overlay"]', hasText: L('Se alle bilder', 'See all photos') });
  for (let t = 0; t < 30 && !((await peek.count()) && (await read.count())); t++) await page.waitForTimeout(400);
  await page.mouse.move(2, 400); // no hover state on a card
  await page.waitForTimeout(1200);
}
await shot('16-search-struck');
for (const i of [1, 2, 3]) hrefs.push(await page.locator('article a[href*="finnkode="]').nth(i).getAttribute('href').catch(() => null));

// ---- Listing panel ----
// Store shots: a page of houses too, so there are houses to match the house photos.
if (STORE) {
  await go('https://www.finn.no/realestate/homes/search.html?location=0.20061&property_type=1&property_type=2&property_type=4');
  hrefs.splice(0, hrefs.length, ...fake.firstWith(['home-5', 'home-6', 'home-7', 'home-4']));
}
const listing = process.env.LISTING ?? fake?.galleryListing() ?? adUrl(await liveListing());
await go(listing);
if (/404|finnes ikke/i.test(await page.locator('h1').first().textContent().catch(() => ''))) throw new Error(`listing page is gone: ${listing}`);
const panel = ui.loc('.bb-panel');
for (let t = 0; t < 30 && !(await panel.count()); t++) await page.waitForTimeout(300);
await page.waitForTimeout(900); // the panel's slide-in fade is over
await shot('20-listing');
await shotEl('21-panel', panel);
await ui.loc('.bb-panel .bb-tagpick .bb-mark').first().click();
await ui.loc('.bb-panel .bb-note').click();
// A home saved earlier may already have a note: carry on after it.
const hadNote = String((await ui.loc('.bb-panel .bb-note').evaluate((el) => el.value ?? el.innerText).catch(() => '')) ?? '').trim();
if (hadNote) { await page.keyboard.press('Control+End'); await page.keyboard.type(' '); }
await page.keyboard.type(L('Fin utsikt fra stua. Spør megleren om fuktmåling i kjelleren.', 'Lovely view from the living room. Ask the agent about damp in the basement.'));
await page.waitForTimeout(900);
await ui.loc('.bb-panel .bb-disclose').click();
await page.waitForTimeout(300);
await shotEl('22-panel-ledger', panel);
await ui.loc('.bb-panel .bb-disclose').click();
// Scroll the panel body to the bottom: condition, facts.
await ui.loc('.bb-panel .bb-p-body').evaluate((el) => el.scrollTo(0, el.scrollHeight));
await shotEl('23-panel-bottom', panel);
await ui.loc('.bb-panel .bb-p-body').evaluate((el) => el.scrollTo(0, 0));
const seeAll = ui.loc('.bb-panel .bb-photo-btns button');
if (await seeAll.count()) {
  await seeAll.first().click();
  await page.waitForTimeout(800);
  await shot('24-gallery');
  const pin = ui.loc('.bb-g .bb-g-tile button[aria-label="' + L('Fest', 'Pin') + '"]');
  if (await pin.count()) { await pin.nth(1).click(); await pin.nth(3).click().catch(() => {}); await page.waitForTimeout(300); await shot('25-gallery-pinned'); }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await shotEl('26-panel-pins', panel);
}
await ui.loc('.bb-panel [data-bb-rule-out]').click();
await page.waitForTimeout(200);
await shotEl('27-panel-strikeform', ui.loc('.bb-panel .bb-p-strike'));
await page.keyboard.press('Escape');
await ui.loc(`.bb-panel .bb-p-tools button[aria-label="${L('Skjul panelet', 'Hide the panel')}"]`).click();
await page.waitForTimeout(700);
if (!(await ui.loc('.bb-ribbon').count())) { console.log('NOTE: tuck-away needed a second click'); await ui.loc(`.bb-panel .bb-p-tools button[aria-label="${L('Skjul panelet', 'Hide the panel')}"]`).click(); await page.waitForTimeout(700); }
await shot('28-ribbon');
await ui.loc('.bb-ribbon').click().catch(() => console.log('NOTE: no ribbon'));
await page.waitForTimeout(300);
for (const h of hrefs.filter(Boolean).slice(0, STORE ? 4 : 2)) {
  await go(new URL(h, 'https://www.finn.no').href);
  await ui.loc('.bb-panel .bb-tagpick .bb-mark').nth(1).click().catch(() => {});
}
await shotEl('29-panel-other', panel);

// ---- Rentals ----
await go('https://www.finn.no/realestate/lettings/search.html?location=0.20061');
for (const i of [0, 1, 2]) {
  await bars.nth(i).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await bars.nth(i).loc(TAGBTN).click();
  await page.waitForTimeout(250);
  await ui.loc('.bb-pop .bb-mark').first().click().catch(() => {});
  await page.keyboard.press('Escape');
}
await bars.nth(0).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -150);
await shot('30-rent-search');
const rentHref = await page.locator('article a[href*="finnkode="]').first().getAttribute('href');
await go(new URL(rentHref, 'https://www.finn.no').href);
await shotEl('31-rent-panel', panel);

// ---- Book ----
await page.goto(dash('#homes'));
if (fake) await fake.fakeCoords(page);
await page.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('listing:') && all[k].kind === 'buy');
  const now = Date.now();
  const a = all[keys[0]];
  if (a?.facts.askingPrice) a.changes.push({ at: now - 3600e3, field: 'askingPrice', from: a.facts.askingPrice + 200000, to: a.facts.askingPrice });
  if (a) await chrome.storage.local.set({ [keys[0]]: a, seenAt: 0 });
});
await page.reload();
await page.waitForTimeout(900);
await page.locator('.bb-kind button').nth(0).click().catch(() => {});
// Store shots: the search shot already shows the one-time "keep an eye on
// prices?" question; answer it here so the book shots show the book itself.
if (process.env.PLACEHOLDERS) {
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, autoCheck: true, autoCheckAsked: true, twinPhotos: 'two', calendarAsked: true, aim: 'buy' } });
  });
  await page.reload();
  await page.waitForTimeout(900);
}
await shot('40-homes', { fullPage: true });
await axe('40-homes');
await page.locator('.bb-kind button').nth(1).click().catch(() => {});
await shot('41-homes-rent', { fullPage: true });
await page.locator('.bb-kind button').nth(0).click().catch(() => {});
const boxes = page.locator('.bb-table tbody input[type=checkbox]');
for (const i of [0, 1, 2]) await boxes.nth(i).check().catch(() => {});
await shot('42-homes-selected');
await page.locator('.bb-selbar .bb-btn--primary').click().catch(() => {});
await page.waitForTimeout(900);
await shot('43-compare', { fullPage: true });
await axe('43-compare');
await page.goto(dash('#map'));
await page.waitForTimeout(2500);
// The three homes picked for Compare stay picked; let go of them so the
// selection bar doesn't sit on the map and the viewing plan.
await page.locator('.bb-selbar button', { hasText: /Fjern valg|Clear selection/ }).click().catch(() => {});
await page.waitForTimeout(400);
await shot('44-map', { fullPage: true });
await axe('44-map');
await page.goto(dash('#viewings'));
await page.mouse.move(2, 2); // no row lit up by a resting pointer
await page.waitForTimeout(800);
await shot('45-viewings', { fullPage: true });
await axe('45-viewings');
await page.goto(dash('#money'));
await page.waitForTimeout(800);
await shot('46-money', { fullPage: true });
await axe('46-money');
await page.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, guideDone: false } });
});
await page.reload();
await page.waitForTimeout(800);
await shot('47-money-guide', { fullPage: true });
await axe('47-money-guide');
await page.goto(dash('#settings'));
await page.waitForTimeout(700);
await shot('48-settings', { fullPage: true });
await axe('48-settings');
await page.goto(dash('#welcome'));
await page.waitForTimeout(700);
await shot('49-welcome', { fullPage: true });
writeFileSync(`${out}/axe.json`, JSON.stringify(axeReport, null, 1));
if (fake) {
  const stored = JSON.stringify(await page.evaluate(() => chrome.storage.local.get(null)));
  const leaks = fake.leaks(stored);
  if (leaks.length) leaksFound.push({ name: 'storage', leaks });
  console.log(leaksFound.length ? `LEAKS: ${JSON.stringify(leaksFound)}` : 'No real addresses, names or headings on any shot or in storage.');
  if (leaksFound.length) process.exitCode = 1;
}
await ctx.close();
