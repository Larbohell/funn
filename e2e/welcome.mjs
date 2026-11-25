// The welcome page as onboarding (Lars, 2026-11-24): buying or renting
// first, then the user's own numbers, and only then a quiet way to finn.no.
// With nothing in Økonomi no card or panel may call a home too expensive.
// Production build, real clicks. Usage: node e2e/welcome.mjs
//   SHOTS=<dir> also saves nb screenshots of each stage, light and dark.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const shots = process.env.SHOTS;
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: shots ? 2 : 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) await p.close().catch(() => {});

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};
const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const until = async (f, ms = 3000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await f()) return true;
  return false;
};
const reset = (settings) =>
  sw.evaluate(async (settings) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({ settings });
  }, settings);
const base = { locale: 'nb', twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true };

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const open = async (hash) => {
  await page.goto('about:blank');
  await page.goto(`chrome-extension://${extId}/dashboard.html#${hash}`);
  await page.waitForTimeout(700);
};
const stage = () => page.locator('.bb-welcome').getAttribute('data-bb-stage').catch(() => null);
const shoot = async (name) => {
  if (!shots) return;
  for (const theme of ['light', 'dark']) {
    await sw.evaluate(async (theme) => {
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, theme } });
    }, theme);
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/${name}-${theme}.png`, fullPage: true });
  }
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, theme: 'system' } });
  });
};

// 1. First visit: the one question, and nothing that sends you to Finn.
await reset({ ...base });
await open('welcome');
check('first visit: welcome title', (await page.locator('.bb-welcome h2').innerText()) === 'Velkommen til Funn');
check('first visit: asks buy or rent', (await stage()) === 'aim' && (await page.locator('.bb-welcome [data-bb-aim]').count()) === 2);
check('first visit: no link to finn.no yet', (await page.locator('.bb-welcome a[href*="finn.no"]').count()) === 0);
await shoot('1-aim');
await page.locator('.bb-welcome [data-bb-aim="buy"]').click();
check('buy saved as the setting', await until(async () => (await store()).settings?.aim === 'buy'));
await page.waitForTimeout(300);

// 2. Buying: own numbers next, with a way back and a "later".
check('buying: finances next', (await stage()) === 'money', await stage());
check('buying: still no finn.no link', (await page.locator('.bb-welcome a[href*="finn.no"]').count()) === 0);
await shoot('2-money-buy');
await page.locator('.bb-welcome-back').click();
check('back: asks again', await until(async () => (await store()).settings?.aim === 'ask' && (await stage()) === 'aim'));
await page.locator('.bb-welcome [data-bb-aim="buy"]').click();
await page.waitForTimeout(300);
await page.locator('[data-bb-welcome="setup"]').click();
await page.waitForTimeout(600);
check('setup opens the walk-through', page.url().endsWith('#money=start') && (await page.locator('.bb-guide').count()) === 1);
check('walk-through does not ask buy or rent again', (await page.locator('.bb-guide [data-bb-aim]').count()) === 0);
// Skip it: back on the overview, ready, with the example-numbers line.
await page.locator('.bb-guide button', { hasText: 'Hopp over' }).click();
check('done: back to the overview', await until(async () => page.url().endsWith('#homes') && (await stage()) === 'ready'));
check('ready: two sketches', (await page.locator('.bb-welcome-fig').count()) === 2);
check('ready: one quiet link to homes for sale', (await page.locator('.bb-welcome a[href*="finn.no/realestate/homes"]').count()) === 1 && (await page.locator('.bb-welcome a.bb-btn').count()) === 0);
check('ready, no finances: says the numbers are examples', (await page.locator('.bb-welcome').innerText()).includes('eksempeltall'));
await shoot('3-ready-buy');

// 3. With equity given, the example line goes.
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, equity: 900000 } });
});
await page.waitForTimeout(400);
check('equity given: no example-numbers line', !(await page.locator('.bb-welcome').innerText()).includes('eksempeltall'));

// 4. Renting: finances next, "later" moves on.
await reset({ ...base });
await open('homes');
check('later visit: plain empty title', (await page.locator('.bb-welcome h2').innerText()) === 'Ingen funn ennå');
await page.locator('.bb-welcome [data-bb-aim="rent"]').click();
check('rent saved', await until(async () => (await store()).settings?.aim === 'rent'));
await page.waitForTimeout(300);
check('renting: finances next', (await stage()) === 'money' && (await page.locator('.bb-welcome h3').innerText()).includes('økonomien'));
await shoot('2-money-rent');
await page.locator('[data-bb-welcome="later"]').click();
check('later: ready', await until(async () => (await stage()) === 'ready'));
check('renting: link to rentals', (await page.locator('.bb-welcome a[href*="finn.no/realestate/lettings"]').count()) === 1);
await shoot('3-ready-rent');

// 5. Pin tip follows the toolbar where the browser can tell.
const pinnedApi = await page.evaluate(() => typeof chrome.action?.getUserSettings === 'function');
if (pinnedApi) {
  const on = await page.evaluate(() => chrome.action.getUserSettings().then((u) => u.isOnToolbar));
  check('pin tip only when not pinned', (await page.locator('.bb-pin-tip').count()) === (on ? 0 : 1), `isOnToolbar=${on}`);
}

// 6. Search cards on finn.no (live): nothing in Økonomi means no "too
// expensive" mark anywhere, and one quiet invite on one card.
await reset({ ...base, aim: 'buy', guideDone: true });
const finn = await ctx.newPage();
const ui = await closedUI(finn);
const CARD = '[data-boligbok="card"]';
const onCards = (sel) => ui.loc(sel, { host: CARD });
const cardsReady = async () => {
  await finn.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  const ok = await until(async () => (await onCards('.bb-card').count()) >= 5, 20000);
  // Finn's cookie notice would sit over the cards.
  // Removing it leaves the page unable to scroll, so give scrolling back too.
  await until(() => finn.evaluate(() => {
    const d = document.querySelectorAll('[id^="sp_message_container"]');
    d.forEach((e) => e.remove());
    if (d.length) for (const el of [document.documentElement, document.body]) { el.classList.remove('sp-message-open'); el.style.overflow = 'auto'; el.style.position = ''; }
    return d.length > 0;
  }), 5000);
  return ok;
};
if (await cardsReady()) {
  await finn.waitForTimeout(800);
  const limits = await onCards('.bb-card-limit').count();
  check('nothing set up: no "over what you can buy for" marks', limits === 0, `${limits} marks`);
  check('nothing set up: one invite, on one card', (await onCards('.bb-card-invite').count()) === 1);
  if (shots) {
    const card = onCards('.bb-card-invite');
    await card.scrollIntoViewIfNeeded();
    await finn.waitForTimeout(400);
    const box = await card.boundingBox();
    if (box) await finn.screenshot({ path: `${shots}/4-card-invite.png`, fullPage: true, clip: { x: Math.max(0, box.x - 30), y: Math.max(0, box.y - 70), width: 600, height: 130 } });
  }
  // Finn moves the page about after load: make sure the invite is on screen before the click.
  const invite = onCards('.bb-card-invite');
  await until(async () => {
    await invite.scrollIntoViewIfNeeded().catch(() => {});
    await finn.waitForTimeout(300);
    const b = await invite.boundingBox();
    return b && b.y > 80 && b.y + b.height < 880;
  }, 6000);
  await invite.click();
  // The overview opens, or the open one comes forward, on the walk-through.
  const atStart = () => ctx.pages().find((p) => p.url().includes('dashboard.html#money=start'));
  check('invite opens the walk-through', await until(async () => !!atStart(), 6000), ctx.pages().map((p) => p.url()).join(' | '));
  await finn.bringToFront();
  // Own numbers given: the invite goes and real limits may show.
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, equity: 400000 }, offers: { amount: 2000000, offers: [] } });
  });
  await cardsReady();
  await finn.waitForTimeout(800);
  check('set up: no invite', (await onCards('.bb-card-invite').count()) === 0);
  check('set up: limit marks are back for homes above 2.4 mill.', (await onCards('.bb-card-limit').count()) > 0);
} else check('finn search page loaded with cards', false);

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
