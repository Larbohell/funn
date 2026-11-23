// Card photo arrows, the cases e2e/card-photos.mjs leaves out: a quick look
// opened while the arrow's read is still on its way reads nothing again;
// pinned photos come first; arrows never sit under Finn's heart; ruled-out
// cards get no arrows; English and dark. Production build, real input.
//
//   npm run build && node e2e/card-photos-more.mjs
// Also: a pointer that jumps onto a photo and rests gets arrows; a card with
// two photos side by side never shows the same one twice.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/card-photos');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=en-GB'],
  ignoreDefaultArgs: ['--hide-scrollbars'],
  viewport: { width: 1440, height: 900 },
  locale: 'en-GB',
  colorScheme: 'dark',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const reads = [];
page.on('request', (r) => {
  if (/\/ad\.html\?finnkode=/.test(r.url()) && r.resourceType() === 'fetch') reads.push((r.url().match(/finnkode=(\d+)/) || [])[1]);
});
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
const store = () => sw.evaluate(() => chrome.storage.local.get(null));

async function load() {
  await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await until(() => page.evaluate(() => { const d = document.querySelectorAll('[id^="sp_message_container"]'); d.forEach((e) => e.remove()); return d.length > 0; }), 8000);
  await page.evaluate(() => { for (const el of [document.documentElement, document.body]) { el.classList.remove('sp-message-open'); el.style.overflow = ''; el.style.position = ''; } });
  await page.waitForTimeout(1500);
}
const CARD = 'article:has(> [data-boligbok="card"])';
const PHOTO = '[data-boligbok="photo"]';
const art = (i) => (typeof i === 'string' ? page.locator(`${CARD}:has(a.sf-search-ad-link[id$="${i}"])`).first() : page.locator(CARD).nth(i));
const idOf = async (i) => ((await art(i).locator('a.sf-search-ad-link').first().getAttribute('id')) || '').match(/\d+/)?.[0];
/** Hover the middle of card i's photo; returns the photo box. */
async function hover(i) {
  await art(i).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const box = await art(i).locator('img').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  return box;
}
const photoHost = (id) => `${PHOTO}[data-id="${id}"]`;

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, twinPhotos: 'two', calendarAsked: true, locale: 'en' } }));
await load();

// ---- A pointer that jumps onto a photo and rests there gets arrows
// (the arrows are made on the way in; they used to wait for another move).
{
  const idr = await idOf(4);
  await art(idr).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await art(idr).locator('img').first().boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); // one jump, no steps
  check('a resting pointer gets arrows without moving again', !!(await until(() => ui.loc('.bb-cp--on', { host: photoHost(idr) }).count(), 2500)));
  await page.mouse.move(5, 450);
}

// ---- English, dark: what the arrows say and look like
const id1 = await idOf(1);
const box1 = await hover(1);
const next = ui.loc('.bb-cp-next', { host: photoHost(id1) });
check('en: next arrow is in English', /^Next photo/.test(await next.evaluate((b) => b.getAttribute('aria-label')).catch(() => '')));
// The arrows never sit under Finn's heart (save) button.
// Finn's heart: the button of Finn's own inside the photo's corner.
const heart = await art(1).evaluate((a) => {
  const img = a.querySelector('img');
  const box = img?.getBoundingClientRect();
  const b = [...a.querySelectorAll('button')].find((x) => !x.closest('[data-boligbok]') && (() => { const r = x.getBoundingClientRect(); return box && r.top >= box.top - 2 && r.bottom <= box.bottom + 2 && r.width > 0; })());
  return b ? b.getBoundingClientRect().toJSON() : null;
});
if (!heart) console.log('note: no heart button of Finn\'s found in this card photo');
const nb = await next.evaluate((b) => b.getBoundingClientRect().toJSON()).catch(() => null);
const overlap = heart && nb && heart.left < nb.right && nb.left < heart.right && heart.top < nb.bottom && nb.top < heart.bottom;
check('arrows keep clear of Finn\'s heart button', !overlap, JSON.stringify({ heart, nb }));
await art(1).screenshot({ path: `${out}/en-dark-hover.png` });

// ---- Race: press the arrow, then open the quick look while the read is on its way
const before = reads.length;
await next.click();
await page.keyboard.press('ArrowDown').catch(() => {});
await ui.loc('[data-bb-peek-btn]', { host: '[data-boligbok="card"]', hostIndex: 1 }).click();
await until(() => ui.loc('.bb-panel--peek', { host: '[data-boligbok="overlay"]' }).count(), 8000);
await page.waitForTimeout(3500);
const mine = reads.slice(before).filter((c) => c === id1);
check('arrow then quick look at once: the home is read once', mine.length === 1, reads.slice(before).join(' '));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
// Cards that show a second photo beside the first never show it twice.
const key = (u) => (u || '').split('?')[0].replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/x/').split('/').pop();
const beside = await art(id1).evaluate((a) => {
  const imgs = [...a.querySelectorAll('img')].filter((i) => !/logo/i.test(i.alt) && !i.closest('[data-boligbok]'));
  return imgs.slice(1).map((i) => i.currentSrc || i.src);
});
const shown1 = await ui.loc('.bb-cp-img', { host: photoHost(id1) }).evaluate((i) => i.currentSrc).catch(() => '');
if (beside.length) check('a card with two photos side by side never shows the same one twice', !!shown1 && !beside.map(key).includes(key(shown1)), `${key(shown1)} vs ${beside.map(key).join(',')}`);
else console.log('note: card has a single photo');
await art(id1).scrollIntoViewIfNeeded();
await hover(id1);
await art(id1).screenshot({ path: `${out}/en-dark-after-press.png` });

// ---- Pinned photos come first: pin one from the middle of the home's gallery
const id2 = await idOf(2);
await hover(2);
await ui.loc('.bb-cp-next', { host: photoHost(id2) }).click();
await until(() => ui.loc('.bb-cp-img', { host: photoHost(id2) }).count(), 10000);
await page.waitForTimeout(800);
// Step a few photos on and note the fifth photo's address, then pin it.
const shownSrc = () => ui.loc('.bb-cp-img', { host: photoHost(id2) }).evaluate((i) => i.currentSrc || i.getAttribute('srcset').split(' ')[0]).catch(() => '');
for (let k = 0; k < 3; k++) { await ui.loc('.bb-cp-next', { host: photoHost(id2) }).click(); await page.waitForTimeout(700); }
const fifth = await shownSrc();
const uri = fifth.replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/default/').split('?')[0];
await sw.evaluate(({ id, uri }) => chrome.storage.local.get(`listing:${id}`).then((r) => {
  const l = r[`listing:${id}`] ?? { id, kind: 'buy', url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, facts: {}, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: Date.now(), changes: [] };
  return chrome.storage.local.set({ [`listing:${id}`]: { ...l, photos: { pinned: [{ uri }], hidden: [] } } });
}), { id: id2, uri });
await load();
await hover(id2);
const before2 = reads.length;
await ui.loc('.bb-cp-next', { host: photoHost(id2) }).click();
await until(async () => (await shownSrc()) !== '', 10000);
await page.waitForTimeout(600);
const firstShown = (await shownSrc()).split('/').pop().split('?')[0];
check('a pinned photo comes first', firstShown === uri.split('/').pop(), `${firstShown} vs ${uri.split('/').pop()}`);
check('…and that read only this home', reads.slice(before2).every((c) => c === id2), reads.slice(before2).join(' '));

// ---- Ruled-out cards: no arrows
const id3 = await idOf(3);
await ui.loc('button[aria-label="Rule out"]', { host: '[data-boligbok="card"]', hostIndex: 3 }).click();
await until(async () => (await store())[`listing:${id3}`]?.rejected);
await page.waitForTimeout(800);
const folded = await art(3).boundingBox();
await page.mouse.move(folded.x + folded.width / 2, folded.y + folded.height / 2);
await page.waitForTimeout(500);
const onStruck = await ui.loc('.bb-cp--on', { host: photoHost(id3) }).count().catch(() => 0);
check('a ruled-out card shows no photo arrows', onStruck === 0);

check('no sideways scroll', (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= Math.max(0, 0), '');
const ours = errors.filter((e) => !/pageStateTracker|#418/.test(e));
check('no script errors from us', ours.length === 0, ours.join(' | '));
await ctx.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
