// Photo arrows inside search cards, in the PRODUCTION build with real mouse
// moves, clicks and key presses.
//
//   npm run build && node e2e/card-photos.mjs
//
// Checks the legal line too: nothing is read until an arrow is pressed on a
// card, then only that card's listing page; photos are fetched ahead only for
// that card, and only after the first press.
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
page.on('pageerror', (e) => errors.push(e.message));
const listingReads = [];
const images = [];
page.on('request', (r) => {
  if (/\/ad\.html\?finnkode=|\/realestate\/[a-z]+\/ad\.html/.test(r.url()) && r.resourceType() === 'fetch') listingReads.push(r.url());
  if (r.resourceType() === 'image' && r.url().includes('images.finncdn.no')) images.push(r.url());
});
const ui = await closedUI(page);
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
const code = (u) => (u.match(/finnkode=(\d+)/) || [])[1];
const readCodes = () => listingReads.map(code);
/** Finn's photo paths carry the finnkode split in threes: /481/322/877_ */
const pathOf = (id) => `/${id.slice(0, -6)}/${id.slice(-6, -3)}/${id.slice(-3)}_`;
const photoName = (u) => (u ? u.replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/x/').split('/').pop() : u);

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, twinPhotos: 'two', calendarAsked: true } }));
await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
// Finn's cookie dialog would take every pointer event; take it away.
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

const CARD = 'article:has(> [data-boligbok="card"])';
const PHOTO = '[data-boligbok="photo"]';
const ids = await page.$$eval(`${CARD} a.sf-search-ad-link`, (as) => as.map((a) => (a.id.match(/\d+/) || [])[0]));
check('search page has cards', ids.length > 10, String(ids.length));
check('no photo roots before anyone goes near a card', (await page.locator(PHOTO).count()) === 0);

// The third card or later (the first can be Finn's rotating "Ukens bolig"),
// with one photo: cards showing two photos side by side step past the
// second (see card-photos-more.mjs), which would throw the counts below off.
const n = await page.$$eval(CARD, (as) => {
  const one = (a) => a.querySelectorAll('img:not([alt*="logo" i])').length === 1;
  const i = as.findIndex((a, i) => i >= 2 && one(a));
  return i < 0 ? 2 : i;
});
const card = page.locator(CARD).nth(n);
// Finn jumps back to the top a while after load; scroll once that is over.
await page.waitForTimeout(1500);
await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(800);
// Read the home after the scroll: Finn may have swapped its first card meanwhile.
const id = await card.locator('a.sf-search-ad-link').evaluate((a) => (a.id.match(/\d+/) || [])[0]);
const boxSel = `${CARD} >> nth=${n} >> div:has(> img:not([alt*="logo" i]))`;
const photoBox = async () => (await page.locator(boxSel).first().boundingBox());
const before = { card: await card.boundingBox(), photo: await photoBox(), sw: await page.evaluate(() => document.documentElement.scrollWidth) };
const finnSrc = await page.locator(boxSel).first().locator('img').first().evaluate((i) => i.currentSrc);

// ---- Hover shows the arrows, inside the photo, moving nothing ----
const pb = before.photo;
await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 4 });
await page.waitForTimeout(300);
/** Our photo root inside the card for `home`, as a closedUI host filter. */
const hostIndexOf = (home) => page.evaluate((h) => [...document.querySelectorAll('[data-boligbok="photo"]')].findIndex((x) => x.dataset.id === h), home);
const host = { host: `${PHOTO}[data-id="${id}"]` };
if (process.env.DEBUG) console.log(pb, await page.evaluate(([x, y]) => [scrollY, document.elementFromPoint(x, y)?.outerHTML.slice(0, 150)], [pb.x + pb.width / 2, pb.y + pb.height / 2]));
check('hovering the photo sets up the arrows for that card', (await hostIndexOf(id)) >= 0);
check('cards nobody went near get no photo root', (await page.locator(PHOTO).count()) <= 3, String(await page.locator(PHOTO).count()));
const next = ui.loc('.bb-cp-next', host);
const prev = ui.loc('.bb-cp-prev', host);
const opacity = (l) => l.evaluate((el) => Number(getComputedStyle(el).opacity));
check('arrows show on hover', (await until(async () => (await opacity(next)) === 1, 1500)) === true);
const nb = await next.boundingBox();
const pvb = await prev.boundingBox();
check('arrows sit inside the photo', nb && pvb && pvb.x > pb.x && nb.x + nb.width < pb.x + pb.width && nb.y > pb.y && nb.y + nb.height < pb.y + pb.height);
check('next arrow says what it does', /^Neste bilde: /.test(await next.getAttribute('aria-label')), await next.getAttribute('aria-label'));
const after = { card: await card.boundingBox(), photo: await photoBox(), sw: await page.evaluate(() => document.documentElement.scrollWidth) };
check("hover moves nothing on Finn's card", JSON.stringify(after.card) === JSON.stringify(before.card) && JSON.stringify(after.photo) === JSON.stringify(before.photo));
check('no sideways scroll', after.sw <= (await page.evaluate(() => document.documentElement.clientWidth)), String(after.sw));
check('nothing read on hover', listingReads.length === 0, readCodes().join(' '));
const ownImages = () => images.filter((u) => u.includes(pathOf(id)));
const ownBefore = new Set(ownImages().map(photoName));
check('no extra photos of the home fetched on hover', ownBefore.size <= 1, [...ownBefore].join(' '));
await page.mouse.move(pb.x + pb.width / 2, pb.y - 200, { steps: 3 });
await page.waitForTimeout(300);
check('arrows hide when the pointer leaves the photo', (await opacity(next)) === 0);

// ---- First press: reads this home only, then shows photo 2 without a flash ----
const url0 = page.url();
const imagesBeforePress = images.length;
await next.click();
const shown = ui.loc('.bb-cp-img', host);
check('first press shows the next photo', !!(await until(() => shown.count(), 12000)));
check('first press reads only this home', readCodes().length === 1 && readCodes()[0] === id, readCodes().join(' '));
check('pressing the arrow does not open the listing', page.url() === url0);
const ready = await shown.evaluate((el) => el.complete && el.naturalWidth > 0);
check('the new photo is decoded before it shows', ready);
const src2 = await shown.evaluate((el) => el.currentSrc);
check('the photo shown is another photo of the same home', src2.includes(pathOf(id)) && photoName(src2) !== photoName(finnSrc), `${photoName(src2)} vs ${photoName(finnSrc)}`);
const count = ui.loc('.bb-cp-count', host);
const countText = await count.innerText();
check('counter says where you are', /^2 av \d+$/.test(countText), countText);
const total = Number(countText.split(' av ')[1]);
await page.waitForTimeout(1500);
const ahead = new Set(ownImages().map(photoName));
check('the next photos of this home are fetched ahead', ahead.size >= Math.min(total, 4), `${ahead.size} photos of ${total}`);
const others = images.slice(imagesBeforePress).filter((u) => ids.some((x) => x !== id && u.includes(pathOf(x))));
const otherNames = new Map();
for (const u of others) {
  const k = ids.find((x) => u.includes(pathOf(x)));
  otherNames.set(k, (otherNames.get(k) ?? new Set()).add(photoName(u)));
}
check('no other card gets photos fetched ahead', otherNames.size === 0, [...otherNames].map(([k, s]) => `${k}: ${[...s].join(',')}`).join(' '));
await page.screenshot({ path: `${out}/browsing.png`, clip: { x: pb.x - 20, y: pb.y - 20, width: pb.width + 40, height: pb.height + 260 } });

// ---- Rapid presses never show a blank photo ----
const blanks = await page.evaluate(() => 0);
let blank = 0;
await next.click();
for (let i = 0; i < 8; i++) {
  const ok = await shown.evaluate((el) => el.complete && el.naturalWidth > 0).catch(() => true);
  if (!ok) blank++;
  await page.waitForTimeout(40);
}
check('stepping on never shows a half-loaded photo', blank === 0 && blanks === 0, String(blank));
check('second press reads nothing more', readCodes().length === 1, readCodes().join(' '));
check('counter moves on', (await count.innerText()).startsWith('3 av'), await count.innerText());

// ---- Back to the start: Finn's own photo, then round to the last ----
await prev.click();
await prev.click();
check("going back to the first shows Finn's own photo again", !!(await until(async () => (await shown.count()) === 0, 3000)));
check('counter says 1', (await count.innerText()).startsWith('1 av'), await count.innerText());
await prev.click();
check('back from the first goes round to the last', !!(await until(async () => (await count.innerText()) === `${total} av ${total}`, 4000)), await count.innerText());
await next.click();
await until(async () => (await shown.count()) === 0, 3000);

// ---- Hidden photos are passed over ----
// Save the home and hide its second photo, the way the gallery does.
const secondName = photoName(src2);
await ui.loc('[data-bb-save]', { host: `article:has(a.sf-search-ad-link[href*="${id}"]) > [data-boligbok="card"]` }).click().catch(() => {});
const saved = await until(() => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), `listing:${id}`), 4000);
if (saved) {
  const hiddenUri = src2.replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/default/');
  await sw.evaluate(([k, uri]) => chrome.storage.local.get(k).then((r) => chrome.storage.local.set({ [k]: { ...r[k], photos: { pinned: [], hidden: [uri] } } })), [`listing:${id}`, hiddenUri]);
  await page.waitForTimeout(500);
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 2 });
  await next.click();
  await until(() => shown.count(), 4000);
  const s = await shown.evaluate((el) => el.currentSrc).catch(() => '');
  check('a photo you hid is passed over', !!s && photoName(s) !== secondName, `${photoName(s)} vs hidden ${secondName}`);
  check('counter leaves hidden photos out', (await count.innerText()) === `2 av ${total - 1}`, await count.innerText());
} else check('saving the home from the card works (to test hidden photos)', false);

// ---- Quick look reuses the page the arrows read ----
const reads = listingReads.length;
await ui.loc('[data-bb-peek-btn]', { host: `article:has(a.sf-search-ad-link[href*="${id}"]) > [data-boligbok="card"]` }).click();
await until(() => ui.loc('.bb-panel--peek', { host: '[data-boligbok="overlay"]' }).count(), 3000);
await page.waitForTimeout(500);
check('quick look does not read the home again', !readCodes().slice(reads).includes(id), readCodes().slice(reads).join(' '));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ---- Keys: J moves to a card, the arrow keys step its photos ----
await page.mouse.click(5, 300);
const before2 = listingReads.length;
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
const kbdId = await page.$eval('article[data-bb-kbd] a.sf-search-ad-link', (a) => (a.id.match(/\d+/) || [])[0]).catch(() => undefined);
await page.keyboard.press('ArrowRight');
await until(() => listingReads.length > before2, 6000);
// The quick look may have read that home ahead already; then nothing new is read.
const keyedReads = readCodes().slice(before2);
check('right arrow key reads only the keyed card (or reuses a page already read)', keyedReads.every((c) => c === kbdId) && (keyedReads.length === 1 || readCodes().slice(0, before2).includes(kbdId)), `${keyedReads.join()} vs ${kbdId}`);
check('the keyed card shows another photo', !!kbdId && !!(await until(() => ui.loc('.bb-cp-img', { host: `${PHOTO}[data-id="${kbdId}"]` }).count(), 6000)));
check('the key card lists the arrow keys', (await ui.loc('.bb-keys-list', { host: '[data-boligbok="overlay"]' }).innerText().catch(() => '')).includes('Bla i bildene'));

// ---- A click on the photo opens the photo viewer; the text under it opens the listing ----
await page.keyboard.press('Escape');
const c0 = page.locator(CARD).nth(n);
await c0.evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(500);
const pb2 = await page.locator(boxSel).first().boundingBox();
await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height / 3, { steps: 3 });
await page.waitForTimeout(200);
const cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [pb2.x + pb2.width / 2, pb2.y + pb2.height / 3]);
check('the pointer is a magnifier over the photo', cursor === 'zoom-in', cursor);
// Step once so the viewer has to open on the photo the card shows, not the first.
await next.click();
await until(() => shown.count(), 6000);
const cardNow = photoName(await shown.evaluate((el) => el.currentSrc).catch(() => ''));
const urlBefore = page.url();
const OVER = '[data-boligbok="overlay"]';
await page.mouse.click(pb2.x + pb2.width / 2, pb2.y + pb2.height / 3);
const big = ui.loc('.bb-g-big:not(.is-leaving)', { host: OVER });
check('a click on the photo opens the photo viewer', !!(await until(() => big.count(), 6000)));
check('…and does not open the listing', page.url() === urlBefore, page.url());
const bigName = photoName(await big.evaluate((el) => el.currentSrc || el.src).catch(() => ''));
check('the viewer opens on the photo the card shows', !!cardNow && bigName === cardNow, `${bigName} vs ${cardNow}`);
check('the viewer has all the photos', !!(await until(async () => /\d+ \/ \d+/.test(await ui.loc('.bb-g-viewer-foot', { host: OVER }).innerText()), 4000)), await ui.loc('.bb-g-viewer-foot', { host: OVER }).innerText().catch(() => ''));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
check('Esc closes the viewer', !!(await until(async () => (await ui.loc('.bb-g', { host: OVER }).count()) === 0, 2000)));
// Keyboard: the photo count button opens the viewer too.
await ui.loc('.bb-cp-all', host).focus();
await page.keyboard.press('Enter');
check('the photo count button opens the viewer from the keyboard', !!(await until(() => ui.loc('.bb-g', { host: OVER }).count(), 3000)));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check('Esc closes the viewer opened from the keyboard', (await ui.loc('.bb-g', { host: OVER }).count()) === 0);
// Ctrl-click keeps Finn's link: the listing opens in a new tab and no viewer.
await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height / 3);
await page.keyboard.down('Control');
const [tab] = await Promise.all([
  ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null),
  page.mouse.click(pb2.x + pb2.width / 2, pb2.y + pb2.height / 3),
]);
await page.keyboard.up('Control');
await tab?.waitForLoadState('domcontentloaded').catch(() => {});
check('Ctrl-click on the photo opens the listing in a new tab', !!tab && tab.url().includes(id), tab?.url());
check('…without opening the viewer', (await ui.loc('.bb-g', { host: OVER }).count()) === 0);
await tab?.close();
// The text under the photo opens the listing as before.
const title = await c0.locator('h2').boundingBox();
await page.mouse.click(title.x + 40, title.y + title.height / 2);
await page.waitForURL(/finnkode=|\/realestate\/homes\/ad/, { timeout: 8000 }).catch(() => {});
check('a click on the title opens the listing', page.url().includes(id), page.url());

// Finn's own scripts complain once its cookie dialog is taken away.
const ours = errors.filter((e) => !/#418|Minified React error #4[12]|pageStateTracker/.test(e));
check('no script errors', ours.length === 0, ours.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
