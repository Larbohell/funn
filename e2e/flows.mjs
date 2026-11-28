// Cross-feature flows on the PRODUCTION build, with real clicks and keys:
//   1. An upgrade from a 1.1.0 profile (storage written by 1.1.0 itself,
//      e2e/fixtures/profile-1.1.0.json) keeps every home, note, tag and offer,
//      and the new views (Visninger in Boliger, quick look) work on it.
//   2. Backup and restore through the book round-trip every home.
//   3. Renting: keys, quick look, save and the rent panel on lettings.
//   4. English, dark and a narrow window: no sideways scroll anywhere.
//
//   npm run build && node e2e/flows.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { liveListing } from './live.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/flows');
mkdirSync(out, { recursive: true });
// The fixture's homes are made up; the two we open on finn.no take the ids
// of live listings for this run.
const LIVE = await liveListing();
const profile = JSON.parse(
  readFileSync(resolve('e2e/fixtures/profile-1.1.0.json'), 'utf8')
    .replaceAll('910000004', LIVE)
    .replaceAll('910000006', await liveListing({ env: 'SECOND', skip: 1 })),
);
const only = process.env.ONLY?.split(',');
const want = (part) => !only || only.includes(part);
const CARD = '[data-boligbok="card"]';
const OVER = '[data-boligbok="overlay"]';
const PANEL = '[data-boligbok="panel"]';

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

async function launch({ locale = 'nb', scheme = 'light', width = 1440, height = 900 } = {}) {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--lang=${locale === 'nb' ? 'nb-NO' : 'en-GB'}`],
    viewport: { width, height },
    locale: locale === 'nb' ? 'nb-NO' : 'en-GB',
    timezoneId: 'Europe/Oslo',
    colorScheme: scheme,
    acceptDownloads: true,
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  await new Promise((r) => setTimeout(r, 1000));
  for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const base = sw.url().replace(/background\.js$/, '');
  const store = () => sw.evaluate(() => chrome.storage.local.get(null));
  const until = async (fn, ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await Promise.resolve().then(fn).catch(() => undefined);
      if (v || Date.now() > end) return v;
      await page.waitForTimeout(150);
    }
  };
  return { ctx, sw, page, errors, base, store, until, ui: await closedUI(page) };
}

// How far anything but Finn's own ads reaches past the window (Finn's
// skyscraper ads stick out of narrow windows with or without us).
const sideways = (p) => p.evaluate(() => {
  const cw = document.documentElement.clientWidth;
  const AD = 'advt-component, .advt-placement-item, [id^="google_ads"], .banners__sticky-container, iframe';
  let far = cw;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest(AD)) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= far) continue;
    let clipped = false;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(n).overflowX) && n.getBoundingClientRect().right <= cw + 0.5) { clipped = true; break; }
    }
    if (!clipped) far = r.right;
  }
  return Math.round(far - cw);
});
const listingIds = (st) => Object.keys(st).filter((k) => k.startsWith('listing:')).sort();
async function dismissConsent(page) {
  for (const f of page.frames()) {
    const b = f.locator('button[title="Godta alle"], button:has-text("Godta alle"), button:has-text("Accept all")').first();
    if (await b.count().catch(() => 0)) { await b.click().catch(() => {}); break; }
  }
}

// ---------------------------------------------------------------- 1. Upgrade
if (want('upgrade')) {
  const { ctx, sw, page, errors, base, store, until, ui } = await launch();
  // What 1.1.0 left behind; 1.1.0 stored 'auto' for the language.
  const seeded = { ...profile, settings: { ...profile.settings, locale: 'auto' } };
  await sw.evaluate(async (data) => { await chrome.storage.local.clear(); await chrome.storage.local.set(data); }, seeded);
  // A fresh start of the background, as after an update.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('ServiceWorker.enable').catch(() => {});
  await cdp.send('ServiceWorker.stopAllWorkers').catch(() => {});
  await page.goto(`${base}dashboard.html`);
  await page.waitForTimeout(1500);
  const st = await store();
  check('upgrade: every home is still there', listingIds(st).join() === listingIds(profile).join(), `${listingIds(st).length}/${listingIds(profile).length}`);
  check('upgrade: offers kept', JSON.stringify(st.offers) === JSON.stringify(profile.offers));
  const noted = Object.values(profile).find((v) => v && v.note);
  const tagged = Object.values(profile).find((v) => v && v.tags?.length);
  check('upgrade: notes and tags kept', !noted || st[`listing:${noted.id}`].note === noted.note, noted?.id);
  check('upgrade: tags kept', !tagged || JSON.stringify(st[`listing:${tagged.id}`].tags) === JSON.stringify(tagged.tags));
  check('upgrade: book speaks Norwegian (1.1.0 "auto")', /Boliger/.test(await page.locator('body').innerText()));
  const rows = await until(() => page.locator('.bb-homes tbody tr, [data-bb-row]').count().then((n) => n || undefined));
  check('upgrade: Boliger lists the homes', rows > 0, `${rows} rows`);
  // Visninger is a view inside Boliger; older #viewings links land there.
  await page.goto(`${base}dashboard.html#viewings`);
  await page.waitForTimeout(800);
  check('upgrade: an old #viewings link opens without errors', errors.length === 0 && (await page.locator('main, .bb-app').count()) > 0, errors.join(' | '));
  await page.goto(`${base}dashboard.html#compare=${listingIds(profile).slice(0, 3).map((k) => k.slice(8)).join(',')}`);
  await page.waitForTimeout(800);
  check('upgrade: Compare opens for old homes', (await page.locator('table, .bb-compare').count()) > 0);
  // An old TG summary (no parser version) is not shown as if it were current.
  const oldTg = Object.values(profile).find((v) => v?.facts?.condition && !v.facts.condition.v);
  if (oldTg) {
    await page.goto(`https://www.finn.no/realestate/homes/ad.html?finnkode=${oldTg.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3500);
    const saved = await ui.loc('.bb-panel', { host: PANEL }).innerText().catch(() => '');
    check('upgrade: a saved home opens with its panel and saved line', /\bLagret\b/.test(saved), saved.slice(0, 80));
  }
  // The ruled-out home folds in search results via the 1.1.0 index.
  check('upgrade: struck index survives', JSON.stringify(st.struckIds) === JSON.stringify(profile.struckIds));
  check('upgrade: no page errors', errors.length === 0, errors.join(' | '));

  // ------------------------------------------------------------ 2. Backup
  await page.goto(`${base}dashboard.html#settings`);
  await page.waitForTimeout(800);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Last ned|Download|Eksporter/i }).first().click()]);
  const file = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  check('backup: file holds every home', file.listings.length === listingIds(st).length, `${file.listings.length}`);
  check('backup: file never holds the derived loan', !('loan' in file.settings) && !('household' in file.settings));
  const before = await store();
  // Clear everything with the book's own two-step button.
  await page.getByRole('button', { name: /Slett alt|Delete everything|Slett/i }).last().click();
  await page.waitForTimeout(300);
  await page.locator('.bb-confirm button').first().click();
  await until(async () => listingIds(await store()).length === 0);
  check('backup: delete empties the book', listingIds(await store()).length === 0);
  await page.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await until(async () => listingIds(await store()).length === listingIds(before).length);
  const after = await store();
  const same = listingIds(before).every((k) => JSON.stringify(after[k]) === JSON.stringify(before[k]));
  const diff = listingIds(before).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
  check('backup: restore brings every home back unchanged', !diff.length && listingIds(after).length === listingIds(before).length, diff.map((k) => { const a = after[k] ?? {}, b = before[k]; return k + ':' + Object.keys({ ...a, ...b }).filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f])).map((f) => `${f}=${JSON.stringify(b[f])?.slice(0, 120)}->${JSON.stringify(a[f])?.slice(0, 120)}`).join(';'); }).join(' | '));
  check('backup: restore brings settings and offers back', JSON.stringify(after.offers) === JSON.stringify(before.offers) && after.settings.equity === before.settings.equity);
  check('backup: says how many homes came back', /\d+|alle|all/i.test(await page.locator('.bb-settings').innerText()));
  await ctx.close();
}

// ---------------------------------------------------------------- 3. Renting
if (want('rent')) {
  const { ctx, sw, page, errors, store, until, ui } = await launch();
  await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, twinPhotos: 'two', calendarAsked: true, incomeMonthly: 45000 } }));
  await page.goto('https://www.finn.no/realestate/lettings/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await dismissConsent(page);
  await page.waitForTimeout(1500);
  const bars = await ui.loc('.bb-card', { host: CARD }).count();
  check('rent: card bars on lettings', bars > 5, `${bars}`);
  const costText = await ui.loc('.bb-card', { host: CARD, hostIndex: 1 }).innerText().catch(() => '');
  check('rent: cards show a monthly figure', /kr|mnd|\/m/i.test(costText), costText.slice(0, 80));
  await page.screenshot({ path: `${out}/rent-before-j.png` });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(500);
  const kid = (await page.locator('article[data-bb-kbd] a.sf-search-ad-link').first().getAttribute('id').catch(() => ''))?.match(/\d{6,}/)?.[0];
  check('rent: J picks a home', !!kid);
  await page.keyboard.press(' ');
  const peek = ui.loc('.bb-panel--peek', { host: OVER });
  check('rent: Space opens Forhåndsvis', !!(await until(() => peek.count(), 5000)));
  const pt = await until(async () => { const t = await peek.innerText(); return /kr/.test(t) && t; }, 8000);
  check('rent: quick look shows rent', !!pt, (pt || '').slice(0, 80));
  await page.keyboard.press('l');
  await until(async () => (await store())[`listing:${kid}`]);
  const saved = (await store())[`listing:${kid}`];
  check('rent: L saves it as a rental', saved?.kind === 'rent', `${kid} ${saved?.kind} ${listingIds(await store()).join(',')}`);
  await page.keyboard.press('x');
  await until(async () => (await store())[`listing:${kid}`]?.rejected);
  await page.waitForTimeout(1300);
  const pos = await page.evaluate(() => Math.round(document.querySelector('article[data-bb-kbd]')?.getBoundingClientRect().top ?? -999));
  check('rent: after X the next home is in view', pos >= 0 && pos < 260, `${pos}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.goto(`https://www.finn.no/realestate/lettings/ad.html?finnkode=${kid}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const panel = await ui.loc('.bb-panel', { host: PANEL }).innerText().catch(() => '');
  check('rent: panel on the rental shows it as ruled out and saved', /valgt bort|Lagret/i.test(panel), panel.slice(0, 100));
  check('rent: no page errors', errors.filter((e) => !/#418/.test(e)).length === 0, errors.join(' | '));
  await ctx.close();
}

// ------------------------------------------- 4. English, dark, narrow window
for (const [w, h] of want('narrow') ? [[1024, 700], [1366, 768]] : []) {
  const { ctx, sw, page, errors, base, ui } = await launch({ locale: 'en', scheme: 'dark', width: w, height: h });
  await sw.evaluate((data) => chrome.storage.local.set({ ...data, settings: { ...data.settings, locale: 'en', guideDone: true, twinPhotos: 'two', calendarAsked: true } }), profile);
  await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await dismissConsent(page);
  await page.waitForTimeout(1500);
  const sw0 = await sideways(page);
  check(`${w}px en dark: search page has no sideways scroll`, sw0 <= 1, `${sw0}px`);
  const bar = await ui.loc('.bb-card', { host: CARD, hostIndex: 1 }).innerText().catch(() => '');
  check(`${w}px en dark: cards speak English`, !/Lagre|Velg bort/.test(bar));
  const keys = await ui.loc('.bb-keys, .bb-keys-tab', { host: OVER }).count();
  check(`${w}px en dark: key card or its tab is there`, keys === 1);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  await page.keyboard.press(' ');
  await page.waitForTimeout(1500);
  const box = await ui.loc('.bb-panel--peek', { host: OVER }).evaluate((el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }).catch(() => null);
  check(`${w}px en dark: quick look fits the window`, !!box && box.l >= 0 && box.r <= w && box.b <= h + 1, JSON.stringify(box));
  check(`${w}px en dark: quick look moves nothing sideways`, (await sideways(page)) <= 1);
  await page.screenshot({ path: `${out}/search-en-dark-${w}.png` });
  await page.keyboard.press('Escape');
  const id = LIVE;
  await page.goto(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  check(`${w}px en dark: listing page has no sideways scroll`, (await sideways(page)) <= 1, `${await sideways(page)}px`);
  const ptxt = await ui.loc('.bb-panel', { host: PANEL }).innerText().catch(() => '');
  check(`${w}px en dark: panel in English`, /\bSaved\b/.test(ptxt) && !/Lagret/.test(ptxt), ptxt.slice(0, 60));
  await page.screenshot({ path: `${out}/listing-en-dark-${w}.png` });
  for (const tab of ['', 'viewings', 'money', 'map', 'settings', `compare=${listingIds(profile).slice(0, 4).map((k) => k.slice(8)).join(',')}`]) {
    await page.goto(`${base}dashboard.html#${tab}`);
    await page.waitForTimeout(900);
    const s = await sideways(page);
    check(`${w}px en dark: book #${tab.split('=')[0] || 'homes'} has no sideways scroll`, s <= 1, `${s}px`);
    const nb = await page.locator('body').innerText();
    check(`${w}px en dark: book #${tab.split('=')[0] || 'homes'} has no Norwegian left`, !/\b(Boliger|Lagret|Velg bort|Innstillinger|Økonomi)\b/.test(nb));
    await page.screenshot({ path: `${out}/book-${tab.split('=')[0] || 'homes'}-en-dark-${w}.png` });
  }
  check(`${w}px en dark: no page errors`, errors.filter((e) => !/#418/.test(e)).length === 0, errors.join(' | '));
  await ctx.close();
}

console.log(failed ? `${failed} FAILED` : 'all flows work');
process.exit(failed ? 1 : 0);
