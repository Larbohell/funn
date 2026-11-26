// Independent checks of the 2026-11-20 afternoon changes, in the PRODUCTION
// build with real clicks and keys, against live finn.no:
//   - card photo click opens the viewer, also the very first click; middle click, text area, cursor
//     outside the photo, photoViewer off = Finn's own behaviour
//   - next/previous with Up/Down by default, J/K when chosen in Settings
//   - the book: no Ønsker tab (old #wishes opens Boliger), an old backup
//     with wishes and search-result choices restores, no theme helper text
//   - equity mark without any income; dark theme keeps card bars readable
//
//   npm run build && node e2e/card-viewer-keys.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/card-viewer-keys');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  ignoreDefaultArgs: ['--hide-scrollbars'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
// Only errors thrown by our code count: Finn's own scripts throw now and then
// (most after its cookie dialog is taken away), with or without the extension.
page.on('pageerror', (e) => (e.stack ?? '').includes('chrome-extension://') && errors.push(e.message));
const ui = await closedUI(page);
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${String(detail).slice(0, 300)})` : ''}`);
}
async function until(fn, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
const setS = (p) => sw.evaluate(async (p) => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, ...p } }); }, p);
const base = `chrome-extension://${new URL(sw.url()).host}/`;
const CARD = 'article:has(> [data-boligbok="card"])';
const OVER = '[data-boligbok="overlay"]';
const viewerOpen = () => ui.loc('.bb-g', { host: OVER }).count();

async function search() {
  await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await until(() => page.evaluate(() => {
    const d = document.querySelectorAll('[id^="sp_message_container"]');
    d.forEach((e) => e.remove());
    return d.length > 0;
  }), 8000);
  await page.evaluate(() => {
    for (const el of [document.documentElement, document.body]) {
      el.classList.remove('sp-message-open');
      el.style.overflow = '';
      el.style.position = '';
    }
  });
  await page.waitForTimeout(1500);
}
/** A card (third or later) with one photo, scrolled to the middle; its photo box and title. */
async function pickCard() {
  const n = await page.$$eval(CARD, (as) => Math.max(2, as.findIndex((a, i) => i >= 2 && a.querySelectorAll('img:not([alt*="logo" i])').length === 1)));
  const card = page.locator(CARD).nth(n);
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(700);
  const id = await card.locator('a.sf-search-ad-link').evaluate((a) => (a.id.match(/\d+/) || [])[0]);
  const photo = await card.locator('div:has(> img:not([alt*="logo" i]))').first().boundingBox();
  const title = await card.locator('h2').boundingBox();
  return { n, card, id, photo, title };
}
const cursorAt = (x, y) => page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [x, y]);

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, twinPhotos: 'two', calendarAsked: true } }));

// ------------------------------------------------------------ Card photo click
await search();
let c = await pickCard();
const px = c.photo.x + c.photo.width / 2;
const py = c.photo.y + c.photo.height / 3;
// Regression (verification 2026-11-20): the click was only caught once the
// pointer had set up the card's arrows, so a first click straight onto a card
// (and every first tap on a touch screen) opened the listing instead.
await page.mouse.move(px, py);
await page.mouse.click(px, py);
check('a first click straight onto a card photo opens the viewer', !!(await until(viewerOpen, 4000)), page.url());
// Lars 2026-11-20: one Escape closes a viewer opened from a photo, never
// the all-photos grid first. Hover the photo first, so a note under the
// pointer (behind the dialog) can't swallow the key either.
await page.waitForTimeout(800);
await page.keyboard.press('Escape');
check('one Escape closes the viewer opened from a card photo', !!(await until(async () => (await viewerOpen()) === 0, 1500)), `grid: ${await ui.loc('.bb-g .bb-g-tile', { host: OVER }).count()}`);
await page.mouse.move(px, py, { steps: 3 });
await page.waitForTimeout(300);
check('magnifier over the photo', (await cursorAt(px, py)) === 'zoom-in', await cursorAt(px, py));
await page.mouse.move(c.title.x + 40, c.title.y + c.title.height / 2, { steps: 3 });
await page.waitForTimeout(300);
const textCursor = await cursorAt(c.title.x + 40, c.title.y + c.title.height / 2);
check('no magnifier over the text under the photo', textCursor !== 'zoom-in', textCursor);

// Middle click keeps Finn's link: a new tab with the listing, no viewer.
await page.mouse.move(px, py, { steps: 2 });
const [tab] = await Promise.all([
  ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null),
  page.mouse.click(px, py, { button: 'middle' }),
]);
await tab?.waitForLoadState('domcontentloaded').catch(() => {});
check('middle click on the photo opens the listing in a new tab', !!tab && tab.url().includes(c.id), tab?.url());
check('…without opening the viewer', (await viewerOpen()) === 0);
await tab?.close();

// Plain click opens the viewer; nothing moves, no sideways scroll; arrows in
// the viewer don't move the list's keys; Esc closes and the list stays put.
const y0 = await page.evaluate(() => scrollY);
const url0 = page.url();
await page.mouse.click(px, py);
check('click on the photo opens the viewer', !!(await until(viewerOpen, 5000)));
check('…and stays on the search', page.url() === url0);
const sw1 = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
check('no sideways scroll with the viewer open', sw1[0] <= sw1[1], String(sw1));
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
check('Down in the viewer does not move to another home', (await page.locator('article[data-bb-kbd]').count()) === 0);
// The grid stays one press away: G, or the "Alle bilder" button.
const tiles = () => ui.loc('.bb-g .bb-g-tile', { host: OVER }).count();
check('the viewer shows "Alle bilder" with an icon', (await ui.loc('.bb-g .bb-g-all svg', { host: OVER }).count()) === 1);
await page.keyboard.press('g');
check('G opens the all-photos grid', !!(await until(async () => (await tiles()) > 0, 2000)));
await ui.loc('.bb-g .bb-g-tile', { host: OVER }).first().click();
check('a photo from the grid opens large', !!(await until(() => ui.loc('.bb-g .bb-g-viewer', { host: OVER }).count(), 2000)));
await page.keyboard.press('Escape');
check('Escape from a photo picked in the grid goes back to the grid', !!(await until(async () => (await tiles()) > 0, 2000)) && (await viewerOpen()) === 1);
await page.keyboard.press('Escape');
check('Esc then closes the viewer', !!(await until(async () => (await viewerOpen()) === 0, 2000)));
await page.mouse.click(px, py);
await until(viewerOpen, 5000);
await page.waitForTimeout(400);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(300);
await ui.loc('.bb-g .bb-g-all', { host: OVER }).click();
check('"Alle bilder" opens the grid', !!(await until(async () => (await tiles()) > 0, 2000)));
await page.keyboard.press('Escape');
check('Esc closes from the grid', !!(await until(async () => (await viewerOpen()) === 0, 2000)));
check('the list stays where it was', (await page.evaluate(() => scrollY)) === y0, `${y0} -> ${await page.evaluate(() => scrollY)}`);
await page.screenshot({ path: `${out}/after-viewer.png` });

// ------------------------------------------------------------ Up/Down keys
await page.mouse.click(5, 300);
const yk = await page.evaluate(() => scrollY);
await page.keyboard.press('ArrowDown');
check('Down goes to a home', !!(await until(() => page.locator('article[data-bb-kbd]').count(), 2000)));
const first = await page.locator('article[data-bb-kbd] a.sf-search-ad-link').getAttribute('id').catch(() => '');
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
const second = await page.locator('article[data-bb-kbd] a.sf-search-ad-link').getAttribute('id').catch(() => '');
check('Down again goes to the next home', !!second && second !== first, `${first} -> ${second}`);
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(400);
check('Up goes back', (await page.locator('article[data-bb-kbd] a.sf-search-ad-link').getAttribute('id').catch(() => '')) === first);
const keyCard = await ui.loc('.bb-keys', { host: OVER }).innerText().catch(() => '');
check('key card shows the arrows, not J and K', keyCard.includes('↓') && !/\bJ\b/.test(keyCard), keyCard.slice(0, 80));
await page.keyboard.press('j');
await page.waitForTimeout(300);
check('J does nothing by default', (await page.locator('article[data-bb-kbd] a.sf-search-ad-link').getAttribute('id').catch(() => '')) === first);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
// Finn's sort menu keeps its own arrow keys.
const sel = page.locator('select').first();
if (await sel.count()) {
  await sel.focus();
  const before = await page.locator('article[data-bb-kbd]').count();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  check("Down in Finn's select is left to it", (await page.locator('article[data-bb-kbd]').count()) === before);
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
}

// J and K chosen in the book's Settings.
const dash = await ctx.newPage();
await dash.goto(`${base}dashboard.html#settings`);
await dash.waitForTimeout(600);
await dash.getByRole('radio', { name: 'J og K' }).check();
check('Settings saves J and K', !!(await until(async () => (await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.skimKeys)) === 'jk', 3000)));
await dash.getByRole('radio', { name: 'J og K' }).screenshot({ path: `${out}/settings-keys.png` }).catch(() => {});
await page.bringToFront();
await page.waitForTimeout(500);
await page.mouse.click(5, 300);
await page.evaluate(() => scrollTo(0, 400));
await page.waitForTimeout(400);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
check('with J and K, Down is the page’s again', (await page.locator('article[data-bb-kbd]').count()) === 0);
await page.keyboard.press('j');
check('with J and K, J goes to a home', !!(await until(() => page.locator('article[data-bb-kbd]').count(), 2000)));
const keyCard2 = await ui.loc('.bb-keys', { host: OVER }).innerText().catch(() => '');
check('key card shows J and K', /J/.test(keyCard2) && !keyCard2.includes('↓'), keyCard2.slice(0, 80));
await page.keyboard.press('Escape');
await setS({ skimKeys: 'arrows' });

// ------------------------------------------------------------ photoViewer off
await setS({ photoViewer: false });
await search();
c = await pickCard();
await page.mouse.move(c.photo.x + c.photo.width / 2, c.photo.y + c.photo.height / 3, { steps: 3 });
await page.waitForTimeout(300);
const offCursor = await cursorAt(c.photo.x + c.photo.width / 2, c.photo.y + c.photo.height / 3);
check('viewer off: no magnifier', offCursor !== 'zoom-in', offCursor);
check('viewer off: no button into the viewer', (await ui.loc('.bb-cp-all', { host: `[data-boligbok="photo"][data-id="${c.id}"]` }).count()) === 0);
await Promise.all([page.waitForURL(/finnkode=/, { timeout: 10000 }).catch(() => {}), page.mouse.click(c.photo.x + c.photo.width / 2, c.photo.y + c.photo.height / 3)]);
check('viewer off: a click on the photo opens the listing', page.url().includes(c.id), page.url());
await setS({ photoViewer: true });

// ------------------------------------------------------------ Equity mark without income
await sw.evaluate(() => chrome.storage.local.set({ offers: { amount: 100_000_000, offers: [{ bank: 'Test', feeMonthly: 50, id: 'o1', ratePct: 5, setupFee: 0, years: 30 }], selected: 'o1' } }));
await setS({ incomeMonthly: 0, equity: 10_000, together: false, budgetMonthly: 0, theme: 'dark' });
await search();
// Regression (verification 2026-11-20): with the dark theme chosen, card bars
// on Finn's white cards got pale ink. They follow the page; the key card
// (its own paper) follows the theme.
const lum = (rgb) => { const [r, g, b] = (rgb.match(/\d+/g) ?? []).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const barInk = await ui.loc('.bb-card', { host: '[data-boligbok="card"]' }).first().evaluate((el) => getComputedStyle(el).color).catch(() => '');
check('dark theme: card bars keep dark ink on Finn’s white cards', !!barInk && lum(barInk) < 0.4, barInk);
const keysBg = await ui.loc('.bb-keys', { host: OVER }).evaluate((el) => getComputedStyle(el).backgroundColor).catch(() => '');
check('dark theme: the key card is dark', !!keysBg && lum(keysBg) < 0.3, keysBg);
const equityMarks = await until(async () => {
  const n = await ui.loc('.bb-card-limit', { host: '[data-boligbok="card"]' }).count();
  return n > 3 ? n : 0;
}, 6000);
const tip = (await ui.loc('.bb-card-limit', { host: '[data-boligbok="card"]' }).first().getAttribute('data-bb-tip').catch(() => '')) || '';
check('equity mark shows with no income set', !!equityMarks && tip.includes('egne penger'), `${equityMarks} marks; ${tip}`);

// ------------------------------------------------------------ The book
await dash.bringToFront();
await dash.goto(`${base}dashboard.html#wishes`);
await dash.waitForTimeout(600);
const nav = await dash.locator('nav').first().innerText();
check('no Ønsker tab', !/Ønsker/.test(nav), nav.replace(/\s+/g, ' '));
check('an old #wishes link opens Boliger', (await dash.locator('nav a[aria-current="page"]').innerText().catch(() => '')).includes('Boliger'));
await dash.goto(`${base}dashboard.html#settings`);
await dash.waitForTimeout(600);
const settingsText = await dash.locator('main').innerText();
check('Settings has no search result choices', !/Søkeresultater/.test(settingsText));
const themeGroup = dash.locator('.bb-set-group', { has: dash.locator('h2', { hasText: 'Utseende' }) }).or(dash.locator('.bb-set-group', { has: dash.locator('input[name="theme"]') })).first();
check('theme setting has no helper text', (await themeGroup.locator('p').count()) === 0, await themeGroup.innerText().catch(() => ''));
await dash.goto(`${base}dashboard.html#money`);
await dash.waitForTimeout(600);
check('Økonomi has no purchase calculator', !(await dash.locator('main').innerText()).includes('Hva kan du kjøpe for'));

// An old backup with wishes and search-result choices restores.
await dash.goto(`${base}dashboard.html#settings`);
await dash.waitForTimeout(600);
const old = {
  app: 'boligbok',
  version: 1,
  exportedAt: Date.now() - 86_400_000,
  settings: { guideDone: true, twinPhotos: 'two', calendarAsked: true, equity: 777_000, wantBedrooms: 3, wantArea: 80, rejectedInResults: 'hide', showCardCost: false, keyboardSkim: false, markSeen: false, grossIncomeYearly: 900000, otherDebt: 10000 },
  listings: [],
};
await dash.locator('input[type=file]').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
const restored = await until(async () => {
  const s = (await sw.evaluate(() => chrome.storage.local.get('settings'))).settings;
  return s?.equity === 777_000 ? s : undefined;
}, 5000);
check('an old backup with wishes restores', !!restored, JSON.stringify(restored ?? {}).slice(0, 200));
check('…and drops what is gone', !!restored && !('wantBedrooms' in restored) && !('rejectedInResults' in restored) && !('grossIncomeYearly' in restored));
await dash.screenshot({ path: `${out}/restored.png` });

check('no page errors from the extension', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
