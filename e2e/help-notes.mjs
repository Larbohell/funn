// The "?" buttons open a small floating note instead of unfolding text in
// place. PRODUCTION build, real clicks and keys: in Finances (Økonomi), the
// loan-offer table headers and the listing panel's ledger on Finn. Checks that
// the note appears next to its button, stays inside the viewport, moves
// nothing on the page, is read out, and closes on Escape (focus back on the
// button), on a click elsewhere, on Tab away and on a second press; that only
// one is open at a time; and that it follows dark paper and English.
//
//   npm run build && node e2e/help-notes.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { adUrl, liveListing } from './live.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const OUT = 'e2e/out/help-notes';
mkdirSync(OUT, { recursive: true });
const W = 1280;
const H = 800;
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: W, height: H },
  locale: 'nb-NO',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const errors = [];

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
const inView = (b, w = W, h = H) => !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= w && b.y + b.height <= h;

const base = {
  aim: 'buy',
  guideDone: true,
  equity: 500000,
  incomeMonthly: 50000,
  twinPhotos: 'two',
  calendarAsked: true,
  watchAsked: true,
  ledgerOpen: true,
};
const offers = { amount: 0, offers: [{ bank: 'Testbank', feeMonthly: 50, id: 'o1', ratePct: 5, setupFee: 0, years: 30 }], selected: 'o1' };
async function seed(settings) {
  await sw.evaluate(async (s) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set(s);
  }, { settings: { ...base, ...settings }, offers });
}

const D = `chrome-extension://${extId}/dashboard.html`;
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(e.message));
async function openMoney(settings = {}) {
  await seed(settings);
  await dash.goto(`${D}#money`);
  await dash.reload();
  await dash.waitForTimeout(900);
}
const pop = dash.locator('.bb-tip--pop.is-on');
/** Where everything on the page is, to tell that nothing moved. */
const layout = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter((e) => !e.classList.contains('bb-sr'))
      .map((e) => {
        const r = e.getBoundingClientRect();
        return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`;
      })
      .join('|'),
  );

// ---------------- Finances ----------------
await openMoney();
const helps = dash.locator('main .bb-whatis');
const nHelps = await helps.count();
check('finances: has "?" buttons', nHelps >= 3, `${nHelps}`);
const first = helps.first();
const before = await layout(dash);
await first.click();
await dash.waitForTimeout(250);
check('finances: a click opens a floating note', (await pop.count()) === 1);
check('finances: the note says what the word means', /BSU|egenkapital/i.test(await pop.innerText().catch(() => '')), await pop.innerText().catch(() => ''));
check('finances: nothing on the page moved', (await layout(dash)) === before);
check('finances: the button says it is open', (await first.getAttribute('aria-expanded')) === 'true');
const fb = await first.boundingBox();
let pb = await pop.boundingBox();
check('finances: the note sits right by its button', !!pb && (Math.abs(pb.y - (fb.y + fb.height)) < 16 || Math.abs(fb.y - (pb.y + pb.height)) < 16), JSON.stringify({ pb, fb }));
check('finances: the note is inside the viewport', inView(pb), JSON.stringify(pb));
const status = await dash.locator(`#${await first.getAttribute('aria-controls')}`).innerText();
check('finances: screen readers get the words', status.length > 20, status);
check('finances: no native title', (await dash.locator('main [title]').count()) === 0);
await dash.screenshot({ path: `${OUT}/finances-nb-light.png`, clip: { x: Math.max(0, fb.x - 360), y: Math.max(0, fb.y - 40), width: 720, height: 240 } });
await dash.keyboard.press('Escape');
await dash.waitForTimeout(150);
check('finances: Escape closes it', (await pop.count()) === 0 && (await first.getAttribute('aria-expanded')) === 'false');
check('finances: Escape puts focus back on the button', await first.evaluate((e) => document.activeElement === e));
check('finances: the screen-reader copy is emptied', (await dash.locator(`#${await first.getAttribute('aria-controls')}`).innerText()) === '');
// Keyboard: Enter opens, Tab away closes.
await dash.keyboard.press('Enter');
await dash.waitForTimeout(150);
check('finances: Enter opens it', (await pop.count()) === 1);
await dash.keyboard.press('Tab');
await dash.waitForTimeout(150);
check('finances: Tab away closes it', (await pop.count()) === 0);
// A second press closes; a click elsewhere closes.
await first.click();
await dash.waitForTimeout(150);
await first.click();
await dash.waitForTimeout(150);
check('finances: a second press closes it', (await pop.count()) === 0);
await first.click();
await dash.waitForTimeout(150);
await pop.click(); // reading it (or selecting its words) keeps it open
await dash.waitForTimeout(100);
check('finances: a click on the note keeps it open', (await pop.count()) === 1);
await dash.mouse.click(W - 20, H - 20);
await dash.waitForTimeout(150);
check('finances: a click elsewhere closes it', (await pop.count()) === 0);
// Only one at a time.
await first.click();
await dash.waitForTimeout(100);
await helps.nth(1).click();
await dash.waitForTimeout(150);
check('finances: opening another closes the first', (await dash.locator('.bb-tip--pop').count()) === 1 && (await first.getAttribute('aria-expanded')) === 'false' && (await helps.nth(1).getAttribute('aria-expanded')) === 'true');
await dash.keyboard.press('Escape');

// ---------------- Loan offer table headers ----------------
const heads = dash.locator('.bb-offer-table th .bb-whatis');
check('offers: every number column has a "?"', (await heads.count()) === 7, `${await heads.count()}`);
const rateHelp = heads.first();
await rateHelp.scrollIntoViewIfNeeded();
await dash.waitForTimeout(100);
const tableBefore = await layout(dash);
await rateHelp.click();
await dash.waitForTimeout(200);
check('offers: rate note talks about your own loan', /prosentpoeng/.test(await pop.innerText().catch(() => '')), await pop.innerText().catch(() => ''));
check('offers: the table did not move', (await layout(dash)) === tableBefore);
const last = heads.last();
await last.click();
await dash.waitForTimeout(200);
pb = await pop.boundingBox();
check('offers: the last column’s note stays inside the viewport', inView(pb), JSON.stringify(pb));
const lb = await last.boundingBox();
await dash.screenshot({ path: `${OUT}/offers-nb-light.png`, clip: { x: Math.max(0, W - 640), y: Math.max(0, lb.y - 40), width: 640, height: 260 } });
await dash.keyboard.press('Escape');
// Narrow window: still inside.
await dash.setViewportSize({ width: 420, height: 800 });
await dash.waitForTimeout(200);
await first.scrollIntoViewIfNeeded();
await first.click();
await dash.waitForTimeout(200);
pb = await pop.boundingBox();
check('narrow window: the note fits the screen', inView(pb, 420, 800) && pb.width <= 420 - 16, JSON.stringify(pb));
await dash.keyboard.press('Escape');
await dash.setViewportSize({ width: W, height: H });

// ---------------- Dark paper, English ----------------
await openMoney({ theme: 'dark', locale: 'en' });
await helps.first().click();
await dash.waitForTimeout(250);
const bg = await pop.evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => '');
const lum = (() => {
  const m = bg.match(/\d+/g)?.map(Number) ?? [255, 255, 255];
  return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000;
})();
check('dark: the note is dark paper', lum < 80, bg);
check('english: the note is in English', /money you put into the purchase|equity/i.test(await pop.innerText().catch(() => '')), await pop.innerText().catch(() => ''));
check('english: the button is named in English', /What does/.test(await helps.first().innerText()));
const db = await helps.first().boundingBox();
await dash.screenshot({ path: `${OUT}/finances-en-dark.png`, clip: { x: Math.max(0, db.x - 360), y: Math.max(0, db.y - 40), width: 720, height: 240 } });
await dash.keyboard.press('Escape');

// ---------------- Listing panel on Finn ----------------
await seed({});
const page = await ctx.newPage();
// Finn's own scripts (Pulse analytics) throw now and then without us; count only errors from our code.
page.on('pageerror', (e) => { if (!/https?:\/\//.test(String(e.stack)) || /chrome-extension:/.test(String(e.stack))) errors.push(e.message); });
const ui = await closedUI(page);
await page.goto(adUrl(await liveListing()), { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
for (const f of page.frames()) {
  const b = f.locator('button:has-text("Godta alle")');
  if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
}
await page.waitForTimeout(1500);
const ledgerHelp = ui.loc('.bb-panel .bb-ledger .bb-whatis');
const panelPop = ui.loc('.bb-tip--pop.is-on', { host: '[data-boligbok="tips"]' });
check('panel: the ledger has "?" buttons', (await ledgerHelp.count()) >= 1);
if (await ledgerHelp.count()) {
  const ledger = ui.loc('.bb-panel .bb-ledger');
  const lb0 = await ledger.boundingBox();
  await ledgerHelp.first().click();
  await page.waitForTimeout(250);
  check('panel: a click opens a floating note', (await panelPop.count()) === 1);
  const lb1 = await ledger.boundingBox();
  check('panel: the ledger did not grow or move', JSON.stringify(lb0) === JSON.stringify(lb1), `${JSON.stringify(lb0)} vs ${JSON.stringify(lb1)}`);
  const ppb = await panelPop.boundingBox();
  check('panel: the note is inside the viewport', inView(ppb), JSON.stringify(ppb));
  const hb = await ledgerHelp.first().boundingBox();
  await page.screenshot({ path: `${OUT}/panel-nb.png`, clip: { x: W - 460, y: Math.max(0, hb.y - 60), width: 460, height: 260 } });
  await panelPop.click();
  await page.waitForTimeout(100);
  check('panel: a click on the note keeps it open (closed shadow roots)', (await panelPop.count()) === 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('panel: Escape closes the note', (await panelPop.count()) === 0);
  check('panel: …and leaves the panel open', (await ui.loc('.bb-panel').count()) === 1);
  // Scrolling the page moves the note along with its button, or lets it go.
  await ledgerHelp.first().click();
  await page.waitForTimeout(150);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(400);
  const after = await panelPop.boundingBox().catch(() => null);
  check('panel: after scrolling the note is with its button or gone', !after || inView(after), JSON.stringify(after));
}

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
