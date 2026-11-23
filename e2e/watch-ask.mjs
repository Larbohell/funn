// "Skal Funn følge med?": background re-checks stay off until the user
// answers, asked on the first save (search card, panel) and, for people who
// saved homes before the question existed, in the book. Production build,
// real clicks.
//
//   npm run build && node e2e/watch-ask.mjs        (SHOTS=dir to keep screenshots)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const shots = process.env.SHOTS ? resolve(process.env.SHOTS) : null;
if (shots) mkdirSync(shots, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
// Keep the one-time two-photo question off the cards these checks use.
await sw.evaluate(() => chrome.storage.local.set({ settings: { twinPhotos: 'two' } }));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => !/#418/.test(e.message) && errors.push(e.message));
const ui = await closedUI(page);

const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const settings = async () => (await store()).settings ?? {};
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
async function shot(name) {
  if (!shots) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function go(p, url) {
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  for (const f of p.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await p.waitForTimeout(1200);
}

// A fresh install: off, not asked, and the hourly round does nothing.
let s = await settings();
check('fresh install: no background checks', s.autoCheck !== true && s.autoCheckAsked !== true, JSON.stringify({ a: s.autoCheck, q: s.autoCheckAsked }));

// ---------------- Search card: the first save asks ----------------
await go(page, 'https://www.finn.no/realestate/homes/search.html?location=0.20061');
const CARD = '[data-boligbok="card"]';
const ASK = ui.loc('.bb-watch-ask--toast', { host: '[data-boligbok="overlay"]' });
check('search: nothing asked before a save', (await ASK.count()) === 0);
const art = page.locator(`article:has(> ${CARD})`).nth(1);
await art.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await ui.loc('.bb-card button[data-bb-save]', { host: CARD, hostIndex: 1 }).click();
check('search: saving a home asks once', await until(async () => (await ASK.count()) === 1));
check('search: the question reads plainly', (await ASK.innerText()).includes('Skal Funn følge med på pris og salg'));
await shot('ask-search');
s = await settings();
check('search: still off while unanswered', s.autoCheck !== true);
// Unsaving with undo still shows its own message beside the question.
await ui.loc('.bb-card button[data-bb-save]', { host: CARD, hostIndex: 1 }).click();
check('search: undo message still shows', await until(async () => (await ui.loc('.bb-toast').innerText()).includes('Fjernet')));
const askBox = await ASK.boundingBox();
const toastBox = await ui.loc('.bb-toast').boundingBox();
check('search: the message sits above the question, not on it', toastBox.y + toastBox.height <= askBox.y, `${toastBox.y + toastBox.height} <= ${askBox.y}`);
await ui.loc('.bb-toast button').click();
await page.waitForTimeout(300);
await ASK.loc('button[data-bb-watch="yes"]').click();
check('search: "Ja" turns checks on', await until(async () => (await settings()).autoCheck === true && (await settings()).autoCheckAsked === true));
check('search: the question goes away', await until(async () => (await ASK.count()) === 0));
check('search: a short thank-you', await until(async () => (await ui.loc('.bb-toast').innerText()).includes('følger med')));
await shot('ask-search-answered');

// ---------------- Panel: asked when unanswered, never again after ----------------
const id = (await art.locator('a[href*="finnkode="]').first().getAttribute('href')).match(/finnkode=(\d+)/)[1];
await go(page, `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`);
check('panel: no question once answered', (await ui.loc('.bb-panel .bb-watch-ask').count()) === 0);
// Back to unanswered (as after an upgrade from 1.1, which had it on).
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, autoCheck: true, autoCheckAsked: undefined } });
});
check('panel: a saved home asks when unanswered', await until(async () => (await ui.loc('.bb-panel .bb-watch-ask').count()) === 1));
await shot('ask-panel');
await ui.loc('.bb-panel .bb-watch-ask button[data-bb-watch="no"]').click();
s = await settings();
check('panel: "Nei takk" keeps checks off', await until(async () => (await settings()).autoCheck === false && (await settings()).autoCheckAsked === true));
check('panel: says where to change it', await until(async () => (await ui.loc('.bb-panel .bb-toast').innerText()).includes('innstillingene')));
check('panel: the question goes away', await until(async () => (await ui.loc('.bb-panel .bb-watch-ask').count()) === 0));

// ---------------- The book: people with saved homes from before ----------------
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, autoCheck: true, autoCheckAsked: undefined } });
});
const book = await ctx.newPage();
book.on('pageerror', (e) => errors.push(e.message));
await book.goto(`chrome-extension://${extId}/dashboard.html#homes`);
const bookAsk = book.locator('.bb-changes-ask .bb-watch-ask');
check('book: asks someone who saved homes before', await until(async () => (await bookAsk.count()) === 1));
if (shots) await book.screenshot({ path: `${shots}/ask-book.png` });
await bookAsk.locator('button[data-bb-watch="yes"]').click();
check('book: "Ja" turns checks on', await until(async () => (await settings()).autoCheck === true && (await settings()).autoCheckAsked === true));
check('book: the question goes away', await until(async () => (await bookAsk.count()) === 0));
// Settings counts as an answer too.
await book.goto(`chrome-extension://${extId}/dashboard.html#settings`);
await book.waitForTimeout(800);
const box = book.locator('.bb-set-group label.bb-check input').first();
check('settings: shows it on', await box.isChecked());
await box.click();
check('settings: turning it off is remembered as an answer', await until(async () => (await settings()).autoCheck === false && (await settings()).autoCheckAsked === true));

check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
await ctx.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
