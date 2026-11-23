// Cards Finn draws with two small photos side by side: on the first one the
// user meets, Funn asks once whether to show one big photo instead, showing
// both with that home's own photos. Production build, real mouse.
// Checks: the question shows (Funn-branded, both variants from the card's
// photos, under the card, nothing of Finn's moved); picking Funn's variant
// widens every two-photo card at once, sharp, arrows still step; it is never
// asked again; after a reload the cards are wide from the very first frame
// with no error from Finn's page; the setting in Settings turns it back;
// closing the question keeps Finn's way and also ends it. Also the card bar order.
//
//   npm run build && node e2e/wide-cards.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/wide-cards');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  ignoreDefaultArgs: ['--hide-scrollbars'],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = sw.url().split('/')[2];
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && /#418|hydrat/i.test(m.text()) && errors.push(m.text()));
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

// From the first frame on: is the watched home's card drawn with two photos?
await page.addInitScript(() => {
  const want = sessionStorage.getItem('bb-watch');
  if (!want) return;
  const tick = () => {
    const a = document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${want}"]`)?.parentElement;
    if (a) {
      const boxes = a.querySelectorAll(':scope > div:has(> img)');
      window.__bbFirst ??= { twoDrawn: boxes.length > 1 && boxes[1].getClientRects().length > 0, at: performance.now() };
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

const URL = 'https://www.finn.no/realestate/homes/search.html?location=0.20061';
async function load() {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await until(() => page.evaluate(() => { const d = document.querySelectorAll('[id^="sp_message_container"]'); d.forEach((e) => e.remove()); return d.length > 0; }), 8000);
  await page.evaluate(() => { for (const el of [document.documentElement, document.body]) { el.classList.remove('sp-message-open'); el.style.overflow = ''; el.style.position = ''; } });
  await page.waitForTimeout(1500);
}
const CARD = 'article:has(> [data-boligbok="card"])';
const art = (id) => page.locator(`${CARD}:has(> a.sf-search-ad-link[href$="finnkode=${id}"])`).first();
const photoHost = (id) => `[data-boligbok="photo"][data-id="${id}"]`;
const boxes = (id) =>
  art(id).evaluate((a) => [...a.querySelectorAll(':scope > div:has(> img)')].map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.bottom), shown: b.getClientRects().length > 0, src: (b.querySelector('img').currentSrc || b.querySelector('img').src).split('?')[0] }; }));
const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const twins = () => page.evaluate(() => [...document.querySelectorAll('article:has(> [data-boligbok="card"])')].filter((a) => a.querySelectorAll(':scope > div:has(> img)').length > 1).map((a) => (a.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') || '').match(/finnkode=(\d+)/)?.[1]));
const shownPhotos = (id) => boxes(id).then((b) => b.filter((x) => x.shown).length);
const ask = () => ui.loc('[data-bb-twin-ask]', { host: '[data-boligbok="overlay"]' });
const centre = async (id) => {
  await art(id).evaluate((a) => a.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(700);
};

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, locale: 'nb' } }));
check('a new user has not been asked', (await settings()).twinPhotos === undefined || (await settings()).twinPhotos === 'ask');
await load();

// ---- Card bar order (Lars): Forhåndsvis, Lagre, Sammenlign, Merkelapper, Notat, Visning, Velg bort
// The first card host on Finn's page is not always a full card (it can be a
// folded or empty one), so take the first that has the tool row.
let labels = [];
for (let i = 0; i < 6 && !labels.length; i++) {
  labels = await ui.loc('.bb-card-tools', { host: '[data-boligbok="card"]', hostIndex: i }).evaluate((el) => [...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).catch(() => []);
}
const want = ['Forhåndsvis', 'Lagre', 'Sammenlign', 'Merkelapper', 'Notat'];
check('card bar starts Forhåndsvis, Lagre, Sammenlign, Merkelapper, Notat', want.every((w, i) => (labels[i] || '').startsWith(w)), labels.join(' | '));
check('rule-out cross stays last', /Velg bort/i.test(labels.at(-1) || ''), labels.at(-1));

// ---- The question on the first two-photo card
const ids = await twins();
if (!ids.length) {
  console.log('FAIL no two-photo card on this search');
  process.exit(1);
}
const id = ids[0];
const singleW = await page.evaluate(() => {
  for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])')) {
    const b = a.querySelectorAll(':scope > div:has(> img)');
    if (b.length === 1 && !a.querySelector('.sf-ad-carousel-desktop-wrapper')) return Math.round(b[0].getBoundingClientRect().width);
  }
});
console.log(`${ids.length} two-photo cards, first ${id}; regular photo width ${singleW}`);
check('no per-card widen icon any more', (await ui.loc('[data-bb-wide-btn]').count()) === 0);
await centre(id);
const before = await boxes(id);
check('two photos side by side to start with', before.length === 2 && before.every((b) => b.shown), JSON.stringify(before.map(({ src, ...b }) => b)));
await until(() => ask().count(), 5000);
check('the question shows once the card is in view', (await ask().count()) === 1);
const txt = await ask().innerText().catch(() => '');
check('it is clearly Funn\'s (name and mark in its head)', /^Funn/.test(txt.trim()) && (await ui.loc('[data-bb-twin-ask] .bb-funn-mark svg', { host: '[data-boligbok="overlay"]' }).count()) === 1, txt.slice(0, 40));
check('it asks one big photo instead of two', txt.includes('Ett stort bilde i stedet for to?'));
check('the variants are named Original and Vår variant', txt.includes('Original') && txt.includes('Vår variant') && !/Funn kan|Funn legger|Funns/.test(txt));
check('it says it can be changed in settings', /endre det i innstillingene\./.test(txt));
{
  const tabs = ctx.pages().length;
  await ui.loc('[data-bb-twin="settings"]', { host: '[data-boligbok="overlay"]' }).click();
  const opened = await until(() => ctx.pages().find((p) => p.url().includes('dashboard.html#settings')), 5000);
  check('"i innstillingene" opens Funn\'s settings', !!opened, ctx.pages().map((p) => p.url()).join(' | '));
  check('…and the question stays until answered', (await ask().count()) === 1 && ctx.pages().length === tabs + 1);
  await opened?.close();
  await page.bringToFront();
  await page.waitForTimeout(400);
}
check('it says no photo is lost: arrows let you browse them all from the search', /Du mister ingen bilder/.test(txt) && /pilene/.test(txt));
check('Funn\'s variant shows the arrows the card gets', (await ui.loc('[data-bb-twin="one"] .bb-twin-arrow', { host: '[data-boligbok="overlay"]' }).count()) === 2);
const previews = await ui.loc('[data-bb-twin-ask]', { host: '[data-boligbok="overlay"]' }).evaluate((el) => ({
  two: [...el.querySelectorAll('[data-bb-twin="two"] img')].map((i) => i.src.split('?')[0]),
  one: [...el.querySelectorAll('[data-bb-twin="one"] img')].map((i) => (i.currentSrc || i.src).split('?')[0]),
}));
const file = (u) => (u || '').split('/').pop();
check('the original shows this home\'s two photos side by side', previews.two.length === 2 && file(previews.two[0]) === file(before[0].src) && file(previews.two[1]) === file(before[1].src), JSON.stringify(previews.two.map(file)));
check('Funn\'s variant shows its first photo big', previews.one.length === 1 && file(previews.one[0]) === file(before[0].src), JSON.stringify(previews.one.map(file)));
const box = await ask().boundingBox();
const card = await art(id).boundingBox();
check('it sits right under the card\'s photos, within the card', box && Math.abs(box.y - before[0].b - 10) <= 2 && box.x >= card.x - 1 && box.x + box.width <= card.x + card.width + 1, JSON.stringify({ box, photosBottom: before[0].b }));
check('nothing of Finn\'s moved while it shows', JSON.stringify((await boxes(id)).map((b) => [b.x, b.y, b.w])) === JSON.stringify(before.map((b) => [b.x, b.y, b.w])));
check('nothing scrolls sideways', !(await sideways()));
await page.screenshot({ path: `${out}/ask.png`, clip: { x: card.x - 20, y: before[0].y - 20, width: card.width + 40, height: box.y + box.height - before[0].y + 40 } });
// It follows the card when the page scrolls.
await page.mouse.wheel(0, 120);
await page.waitForTimeout(400);
const after = await boxes(id);
const box2 = await ask().boundingBox();
check('it follows the card when scrolling', box2 && Math.abs(box2.y - after[0].b - 10) <= 2, `${box2?.y} vs ${after[0].b}`);

// ---- Pick Funn's variant
await ui.loc('[data-bb-twin="one"]', { host: '[data-boligbok="overlay"]' }).click();
await page.waitForTimeout(800);
check('the choice is stored', (await settings()).twinPhotos === 'one', (await settings()).twinPhotos);
check('the question is gone', (await ask().count()) === 0);
const wide = await boxes(id);
check('the card now shows one photo', wide.filter((b) => b.shown).length === 1, JSON.stringify(wide.map(({ src, ...b }) => b)));
check('as wide as a regular card\'s', Math.abs(wide[0].w - singleW) <= 2 && Math.abs(wide[0].h - Math.round((singleW * 9) / 16)) <= 3, `${wide[0].w}x${wide[0].h}`);
const allWide = await Promise.all(ids.map(shownPhotos));
check('every two-photo card on the page changed with it', allWide.every((n) => n === 1), allWide.join(','));
check('nothing scrolls sideways', !(await sideways()));
const sizes = await art(id).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'));
check('Finn\'s photo gets the regular card sizes, so it is sharp', /625px/.test(sizes || ''), sizes);
await page.waitForTimeout(1500);
const cur = await art(id).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').currentSrc);
check('a large enough file is drawn', /\/(960|1280|1600)w\//.test(cur), cur);

// Arrows step and fill the wide photo.
await centre(id);
const a0 = (await boxes(id))[0];
await page.mouse.move(a0.x + a0.w / 2, a0.y + a0.h / 2);
await page.waitForTimeout(500);
await ui.loc('.bb-cp-next', { host: photoHost(id) }).click();
const img = await until(() => ui.loc('.bb-cp-img', { host: photoHost(id) }).boundingBox(), 10000);
check('next arrow shows another photo, filling the wide photo', img && Math.abs(img.width - a0.w) <= 2 && Math.abs(img.height - a0.h) <= 2, JSON.stringify(img));
const count = await ui.loc('.bb-cp-all', { host: photoHost(id) }).innerText().catch(() => '');
check('counter shows "2 av N"', /^2 av \d+/.test(count.trim()), count);
await art(id).screenshot({ path: `${out}/wide.png` });

// ---- Reload: wide from the first frame, and not asked again
await page.evaluate((id) => sessionStorage.setItem('bb-watch', id), id);
errors.length = 0;
await load();
const first = await page.evaluate(() => window.__bbFirst);
check('after a reload the card is wide from the first frame', first && first.twoDrawn === false, JSON.stringify(first));
check('no error from Finn\'s page (hydration)', errors.length === 0, errors.join(' | ').slice(0, 300));
await page.evaluate(() => sessionStorage.removeItem('bb-watch'));
await centre(id);
await page.waitForTimeout(1200);
check('never asked again', (await ask().count()) === 0);

// ---- The setting turns it back
const book = await ctx.newPage();
await book.goto(`chrome-extension://${extId}/dashboard.html#settings`);
const box3 = book.locator('label.bb-check', { hasText: 'Vis ett stort bilde på annonser med to små bilder' });
check('Settings has the switch, on', (await box3.count()) === 1 && (await box3.locator('input').isChecked()));
await box3.locator('input').click();
await book.waitForTimeout(400);
check('turning it off stores "two"', (await settings()).twinPhotos === 'two');
await page.bringToFront();
await page.waitForTimeout(600);
check('the open search page goes back to two photos at once', (await shownPhotos(id)) === 2);
const sizesBack = await art(id).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'));
check('Finn\'s own sizes are back', /310px/.test(sizesBack || ''), sizesBack);
await book.bringToFront();
await box3.locator('input').click();
await book.waitForTimeout(400);
check('turning it on again stores "one"', (await settings()).twinPhotos === 'one');
await book.close();

// ---- Closing the question keeps Finn's way, and ends it too
await setSettings({ twinPhotos: 'ask' });
await load();
await centre(id);
await until(() => ask().count(), 5000);
check('asked again only because the test reset it', (await ask().count()) === 1);
await ui.loc('[data-bb-twin="close"]', { host: '[data-boligbok="overlay"]' }).click();
await page.waitForTimeout(500);
check('the close button stores "two"', (await settings()).twinPhotos === 'two');
check('the question is gone', (await ask().count()) === 0);
check('the cards keep two photos', (await shownPhotos(id)) === 2);
if (ids[1]) {
  await centre(ids[1]);
  await page.waitForTimeout(1000);
  check('the next two-photo card does not ask', (await ask().count()) === 0);
}

// ---- Picking the original also ends it
await setSettings({ twinPhotos: 'ask' });
await load();
await centre(id);
await until(() => ask().count(), 5000);
await ui.loc('[data-bb-twin="two"]', { host: '[data-boligbok="overlay"]' }).click();
await page.waitForTimeout(500);
check('picking the original stores "two"', (await settings()).twinPhotos === 'two');
check('…and the question is gone', (await ask().count()) === 0);

check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 300));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
