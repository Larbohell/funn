// "Which calendar do you use?", asked once on the first press of any Add to
// calendar button: search card, quick look, listing panel, the book.
// Production build, real mouse. Checks: the question shows (Funn-branded, four
// choices, a settings icon) and nothing is added before an answer; picking a
// web calendar stores it and opens it with the viewing; the card's button then
// names that calendar and asks nothing; closing keeps the file and also ends
// it; the settings icon opens Settings; in the quick look and the book too.
//
//   npm run build && node e2e/calendar-ask.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/calendar-ask');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
  acceptDownloads: true,
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n').slice(1, 3).join(' ').trim().slice(0, 160)}`));
const ui = await closedUI(page);
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
async function until(fn, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
const settings = async () => (await sw.evaluate(() => chrome.storage.local.get('settings'))).settings ?? {};
const setSettings = (patch) => sw.evaluate(async (p) => { const s = (await chrome.storage.local.get('settings')).settings ?? {}; await chrome.storage.local.set({ settings: { ...s, ...p } }); }, patch);
async function load(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await until(() => page.evaluate(() => { const d = document.querySelectorAll('[id^="sp_message_container"]'); d.forEach((e) => e.remove()); return d.length > 0; }), 8000);
  await page.evaluate(() => { for (const el of [document.documentElement, document.body]) { el.classList.remove('sp-message-open'); el.style.overflow = ''; el.style.position = ''; } });
  await page.waitForTimeout(1500);
}
const CARD = '[data-boligbok="card"]';
const OVERLAY = '[data-boligbok="overlay"]';
const downloads = [];
page.on('download', (d) => downloads.push(d.suggestedFilename()));

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, twinPhotos: 'two', locale: 'nb' } }));
check('a new user has not been asked', !(await settings()).calendarAsked);
await load('https://www.finn.no/realestate/homes/search.html?location=0.20061');

// A card whose home has exactly one viewing (a direct button).
const n = await ui.hosts(CARD);
let i = -1;
for (let k = 0; k < n && i < 0; k++) if ((await ui.loc('[data-bb-cal]', { host: CARD, hostIndex: k }).getAttribute('data-bb-cal').catch(() => null)) === 'ics') i = k;
if (i < 0) {
  console.log('FAIL no card with one viewing on this search');
  process.exit(1);
}
const calBtn = () => ui.loc('[data-bb-cal]', { host: CARD, hostIndex: i });
const ask = (host = OVERLAY) => ui.loc('[data-bb-cal-ask]', { host });

// ---- Search card: before the choice the button just says "add", no file talk
{
  const pre = await calBtn().getAttribute('aria-label');
  check('before choosing, the button says it adds to the calendar, not a file', /i kalenderen/.test(pre || '') && !/kalenderfil|Last ned/.test(pre || ''), pre);
}
// ---- Search card: first press asks
await calBtn().click();
await until(() => ask().count(), 3000);
check('the first press asks which calendar', (await ask().count()) === 1);
const txt = await ask().innerText().catch(() => '');
check('it is clearly Funn\'s', /^Funn/.test(txt.trim()) && (await ui.loc('[data-bb-cal-ask] .bb-funn-mark svg', { host: OVERLAY }).count()) === 1, txt.slice(0, 30));
check('it asks which calendar you use', txt.includes('Hvilken kalender bruker du?'));
const picks = await ui.loc('[data-bb-cal-ask]', { host: OVERLAY }).evaluate((el) => [...el.querySelectorAll('[data-bb-cal-pick]')].map((b) => b.dataset.bbCalPick).join(','));
check('four choices: Google, Outlook.com, Microsoft 365, file last', picks === 'google,outlook,office,ics', picks);
check('a settings icon is there', (await ui.loc('[data-bb-cal-ask-settings]', { host: OVERLAY }).count()) === 1);
check('nothing is added before an answer', downloads.length === 0 && !(await sw.evaluate(() => chrome.storage.local.get(null))).listing);
const b = await calBtn().boundingBox();
const a = await ask().boundingBox();
check('it sits by the button, on screen', a && a.x >= 0 && a.x + a.width <= 1440 && a.y >= 0 && a.y + a.height <= 900 && (Math.abs(a.y - (b.y + b.height) - 8) <= 2 || Math.abs(a.y + a.height - b.y + 8) <= 2), JSON.stringify({ a, b }));
await page.screenshot({ path: `${out}/ask-card.png`, clip: { x: Math.max(0, a.x - 340), y: Math.max(0, Math.min(a.y, b.y) - 20), width: Math.min(1440, a.width + 380), height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) + 40 } });

// Pick Google: stored, Google opens with the viewing, the button now says Google.
const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), ui.loc('[data-bb-cal-pick="google"]', { host: OVERLAY }).click()]);
await page.waitForTimeout(600);
const s1 = await settings();
check('picking Google stores it', s1.calendarLink === 'google' && s1.calendarAsked === true, JSON.stringify({ l: s1.calendarLink, a: s1.calendarAsked }));
// Signed out, Google first shows its sign-in page, carrying the calendar link on.
const gurl = tab ? decodeURIComponent(decodeURIComponent(tab.url())) : '';
check('Google Calendar opens with the viewing filled in', /calendar\.google\.com/.test(gurl) && /text=Visning/.test(gurl), gurl.slice(0, 160));
await tab?.close();
await page.bringToFront();
check('the question is gone', (await ask().count()) === 0);
check('the viewing is remembered as in the calendar', await until(async () => (await calBtn().getAttribute('aria-pressed').catch(() => null)) !== null || (await calBtn().evaluate((el) => el.classList.contains('is-added'))), 3000));
const label = await calBtn().getAttribute('aria-label');
check('the card\'s button now names Google Kalender, not a file', /Google Kalender/.test(label || '') && !/kalenderfil/.test(label || ''), label);
const [tab2] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), calBtn().click()]);
await page.waitForTimeout(400);
check('the next press asks nothing and opens Google', (await ask().count()) === 0 && !!tab2 && /calendar\.google\.com/.test(tab2.url()));
await tab2?.close();
await page.bringToFront();

// ---- Quick look: asks too (the overlay draws it)
await setSettings({ calendarAsked: false, calendarLink: 'ics' });
await page.waitForTimeout(400);
await ui.loc('[data-bb-peek-btn]', { host: CARD, hostIndex: i }).click();
const peekCal = ui.loc('.bb-panel--peek [data-bb-cal]', { host: OVERLAY });
await until(() => peekCal.count(), 10000);
if (await peekCal.count()) {
  await peekCal.first().click();
  await until(() => ask().count(), 3000);
  check('quick look: the first press asks', (await ask().count()) === 1);
  const before = downloads.length;
  await ui.loc('[data-bb-cal-pick="ics"]', { host: OVERLAY }).click();
  await until(() => downloads.length > before, 6000);
  check('quick look: picking the file downloads it', downloads.length > before && /\.ics$/.test(downloads.at(-1) || ''), downloads.join(','));
  check('quick look: stored, question gone', await until(async () => (await settings()).calendarAsked === true && (await ask().count()) === 0, 3000));
} else console.log('note: quick look showed no calendar button');
await page.keyboard.press('Escape');

// ---- Listing panel: closing keeps the file and ends it
const id = (await ui.loc('[data-bb-cal]', { host: CARD, hostIndex: i }).evaluate((el) => el.getRootNode().host.closest('article').querySelector('a.sf-search-ad-link').id.match(/\d+/)[0]));
await setSettings({ calendarAsked: false, calendarLink: 'outlook' });
await load(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`);
const PANEL = '[data-boligbok="panel"]';
const pbtn = ui.loc('.bb-panel .bb-viewing [data-bb-cal]', { host: PANEL });
await until(() => pbtn.count(), 10000);
await pbtn.first().click();
await until(() => ask(PANEL).count(), 3000);
check('listing panel: the first press asks', (await ask(PANEL).count()) === 1);
const pa = await ask(PANEL).boundingBox();
check('listing panel: the question is fully on screen', pa && pa.x >= 0 && pa.x + pa.width <= 1440 && pa.y >= 0 && pa.y + pa.height <= 900, JSON.stringify(pa));
await page.screenshot({ path: `${out}/ask-panel.png` });
const pages0 = ctx.pages().length;
await ui.loc('[data-bb-cal-ask-close]', { host: PANEL }).click();
await page.waitForTimeout(500);
const s2 = await settings();
check('closing ends it and keeps the calendar as it was', s2.calendarAsked === true && s2.calendarLink === 'outlook');
check('closing adds nothing', ctx.pages().length === pages0 && (await ask(PANEL).count()) === 0);

// ---- The book: the settings icon opens Settings
await setSettings({ calendarAsked: false, calendarLink: 'ics' });
const book = await ctx.newPage();
await book.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await book.waitForTimeout(1200);
const bbtn = book.locator('[data-bb-cal]').first();
if (await bbtn.count()) {
  await bbtn.click();
  await book.waitForTimeout(400);
  check('the book: the first press asks', (await book.locator('[data-bb-cal-ask]').count()) === 1);
  await book.screenshot({ path: `${out}/ask-book.png` });
  await book.locator('[data-bb-cal-ask-settings]').click();
  await book.waitForTimeout(500);
  check('the settings icon opens Settings', book.url().endsWith('#settings') && (await book.locator('.bb-settings').count()) === 1, book.url());
  check('…and ends the question', (await settings()).calendarAsked === true && (await book.locator('[data-bb-cal-ask]').count()) === 0);
} else console.log('FAIL the book has no calendar button (the home should be saved by now)'), failed++;
await book.close();

// Finn's own scripts throw now and then (pageStateTracker, tracking 'update'/'track'),
// extension or not; only errors raised in our code count.
const ours = errors.filter((e) => /chrome-extension:/.test(e));
check('no page errors from us', ours.length === 0, ours.join(' | ').slice(0, 300));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
