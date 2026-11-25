// Search overlay: quick look ("Forhåndsvis"), keyboard browsing, fit line and the
// comparison tray, in the PRODUCTION build with real clicks and key presses.
//
//   npm run build && node e2e/overlay.mjs
//
// Also checks the legal line: no listing page is read until the user asks
// for one, and then only that one.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/overlay');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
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
page.on('request', (r) => {
  if (/\/ad\.html\?finnkode=|\/realestate\/[a-z]+\/ad\.html/.test(r.url()) && r.resourceType() === 'fetch') listingReads.push(r.url());
});
const ui = await closedUI(page);
const store = () => sw.evaluate(() => chrome.storage.local.get(null));
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(120);
  }
}

await sw.evaluate(() =>
  chrome.storage.local.set({
    settings: { equity: 1200000, incomeMonthly: 60000, leftMonthly: 20000, guideDone: true, twinPhotos: 'two', calendarAsked: true },
    offers: { amount: 0, offers: [{ bank: 'DNB', feeMonthly: 50, id: 'x1', ratePct: 5.2, setupFee: 0, years: 25 }], selected: 'x1' },
  }),
);

await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
for (const f of page.frames()) {
  const b = f.locator('button:has-text("Godta alle")');
  if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
}
await page.waitForTimeout(2500);

const CARD = '[data-boligbok="card"]';
const OVER = '[data-boligbok="overlay"]';
check('month bar shows on cards', (await ui.loc('.bb-mb', { host: CARD }).count()) > 3);
check('no listing page read before anyone asks', listingReads.length === 0, listingReads.join(' '));

// ---- Key card is there from the start, right of the results ----
const keysBox = await ui.loc('.bb-keys', { host: OVER }).evaluate((el) => el.getBoundingClientRect().toJSON()).catch(() => null);
const listBox = () => page.evaluate(() => document.querySelector('.sf-result-list').getBoundingClientRect().toJSON());
const before = await listBox();
check('key card shows on the search page without pressing anything', !!keysBox);
check('key card sits right of the results', !!keysBox && keysBox.left >= before.right, `${keysBox?.left} vs ${before.right}`);

// ---- Quick look ----
const peekBtn = (i) => ui.loc('[data-bb-peek-btn]', { host: CARD, hostIndex: i });
const ids = await page.$$eval(`article:has(> ${CARD}) a.sf-search-ad-link`, (as) => as.map((a) => a.id));
// Finn's side ad columns may be overlapped (Lars okayed it); the banner above
// the results and the ads between result cards may not.
const ads = () => page.evaluate(() => [...document.querySelectorAll('advt-component, iframe[id^="google_ads_iframe"]')].filter((e) => !e.closest('.banners__sticky-container, .banners__skyscraper')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 20 && r.height > 20 && r.bottom > 0 && r.top < innerHeight).map((r) => [r.left, r.top, r.right, r.bottom]));
const boxOf = (loc) => loc.evaluate((e) => { if (getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).catch(() => null);
const hit = (a, b) => !!a && !!b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
// Regression (verification 2026-11-20): opened at the top of the page, the
// quick look sat on Finn's banner ad above the results.
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(500);
await page.mouse.click(1, 1); // a click on Finn's page, so the keys start fresh
await peekBtn(2).click();
const panel = ui.loc('.bb-panel--peek', { host: OVER });
check('quick look opens beside the results', !!(await until(() => panel.count())));
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(700);
const topAds = await ads();
const peekBox = await boxOf(panel);
check('quick look keeps clear of Finn ads at the top of the page', topAds.length > 0 && !!peekBox && !topAds.some((a) => hit(a, peekBox)), `${topAds.length} ads on screen, panel top ${peekBox?.[1]}`);
check('the open card is marked', (await page.locator('article[data-bb-peek]').count()) === 1);
const during = await listBox();
check('opening the quick look moves nothing on Finn\'s page', during.left === before.left && during.width === before.width, `${before.left}/${before.width} -> ${during.left}/${during.width}`);
const pb = await panel.evaluate((el) => el.getBoundingClientRect().toJSON());
check('quick look floats left of the results', pb.right <= during.left, `${pb.right} vs ${during.left}`);
check('quick look and key card do not overlap', !keysBox || pb.right <= keysBox.left);
check('quick look is wide enough to read', pb.width >= 440, `${pb.width}`);
// Photos are browsed inside the card now; the quick look links to the viewer instead.
const allPhotos = ui.loc('button.bb-btn', { host: OVER, hasText: 'Se alle bilder' });
check('quick look links to all the photos once the page is read', !!(await until(() => allPhotos.count(), 12000)));
check('quick look has no big photo of its own', (await ui.loc('.bb-peek-photo', { host: OVER }).count()) === 0);
const bodyW = await ui.loc('.bb-p-body', { host: OVER }).evaluate((el) => [el.scrollWidth, el.clientWidth]);
check('quick look has no sideways scroll', bodyW[0] <= bodyW[1], String(bodyW));
const code = (u) => (u.match(/finnkode=(\d+)/) || u.match(/\/(\d+)(?:[?#]|$)/) || [])[1];
const readCodes = () => listingReads.map(code);
check('the listing page is read on request', readCodes()[0] === ids[2], readCodes().join(' '));
await page.waitForTimeout(1500);
check('then only the home before and after are read ahead', listingReads.length <= 3 && readCodes().slice(1).every((c) => c === ids[1] || c === ids[3]), readCodes().join(' '));
const text = await panel.innerText();
check('quick look shows a monthly cost', /kr/.test(text) && /i måneden|mnd/.test(text), text.slice(0, 80));
await page.screenshot({ path: `${out}/quick-look.png` });
// The note reads as paper while you write: no wash, no resize handle, it grows
const note = ui.loc('.bb-note', { host: OVER });
await note.click();
await page.waitForTimeout(300);
const noteBefore = await note.evaluate((el) => el.offsetHeight);
await page.keyboard.type('Lyst\nStille gate\nSpør om fellesgjeld\nSjekk loftsbod\nBalkong mot sør');
const noteLook = await note.evaluate((el) => { const cs = getComputedStyle(el); return { bg: cs.backgroundColor, resize: cs.resize, h: el.offsetHeight }; });
check('the note has no wash or resize handle while writing', /rgba\(0, 0, 0, 0\)|transparent/.test(noteLook.bg) && noteLook.resize === 'none', JSON.stringify(noteLook));
check('the note grows with what you write', noteLook.h > noteBefore, `${noteBefore} -> ${noteLook.h}`);
await page.screenshot({ path: `${out}/note.png` });
for (let i = 0; i < 5; i++) await page.keyboard.press('Control+Backspace');
await page.keyboard.press('Control+a');
await page.keyboard.press('Delete');
await page.mouse.click(5, 300);
await page.waitForTimeout(700);

// J follows with the panel, without closing and reopening it
await panel.evaluate((el) => (el.dataset.e2eMark = '1'));
const readsBeforeJ = listingReads.length;
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(150);
const nextText = await panel.innerText();
check('J shows the next home\'s full details at once (read ahead)', /Slik er det regnet/.test(nextText) && !/Henter resten/.test(nextText));
await page.waitForTimeout(550);
const peekId = await page.locator('article[data-bb-peek] a.sf-search-ad-link').first().getAttribute('id').catch(() => null);
check('J moves the quick look to the next home', peekId === ids[3], `${peekId} vs ${ids[3]}`);
check('the panel stays open while moving (no close and reopen)', (await panel.evaluate((el) => el.dataset.e2eMark)) === '1');
await page.waitForTimeout(1500);
const afterJ = readCodes().slice(readsBeforeJ);
check('landing on a home read ahead does not read it again; only the new neighbour is read', afterJ.length <= 1 && afterJ.every((c) => c === ids[4]), afterJ.join(' '));
// Holding J does not read every page it passes
const readsBeforeRun = listingReads.length;
for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
await page.waitForTimeout(2500);
const run = readCodes().slice(readsBeforeRun);
check('fast J presses read only where you stop and its neighbours', run.length <= 3 && run.every((c) => [ids[6], ids[7], ids[8]].includes(c)), `${run.join(' ')} / ${ids.slice(5, 9).join(' ')}`);
const opened = Object.keys((await store()).opened ?? {});
check('homes J flew past do not count as seen', ![ids[4], ids[5], ids[6]].some((c) => opened.includes(c)), opened.join(' '));
// The photo viewer opened from the quick look sits above the key card
await allPhotos.click();
await until(() => ui.loc('.bb-g', { host: OVER }).count(), 3000);
const keysCovered = await ui.loc('.bb-keys', { host: OVER }).evaluate((el) => {
  const r = el.getBoundingClientRect();
  const top = el.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !el.contains(top);
}).catch(() => true);
check('the photo viewer covers the key card', keysCovered);
// Esc closes the viewer (opened on its grid of photos)
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const gv = await ui.loc('.bb-g', { host: OVER }).count(), pv = await panel.count();
check('Esc closes the photo viewer first', gv === 0 && pv === 1, `viewer ${gv}, panel ${pv}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
check('Esc closes the quick look', (await panel.count()) === 0);
const after = await listBox();
check('closing moves nothing either', after.left === before.left && after.width === before.width);
const readsAtClose = listingReads.length;
await page.waitForTimeout(1500);
check('nothing is read while the quick look is closed', listingReads.length === readsAtClose);

// Regression: after a click on a card button, J then Space pressed that
// button again (unsaving the home you left) instead of opening a quick look.
await ui.loc('button[aria-label="Lagre"]', { host: CARD, hostIndex: 4 }).click();
await page.waitForTimeout(700);
const savedN = () => store().then((st) => Object.keys(st).filter((k) => k.startsWith('listing:')).length);
const n0 = await savedN();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
await page.keyboard.press(' ');
await page.waitForTimeout(700);
check('after clicking Lagre, J then Space opens the quick look', (await panel.count()) === 1);
check('…and does not unsave the home clicked before', (await savedN()) === n0, `${n0} -> ${await savedN()}`);
// Regression: one Esc closed both an open tag menu and the quick look.
const focusIdx = await page.evaluate(() => [...document.querySelectorAll('article:has(> [data-boligbok="card"])')].findIndex((a) => a.hasAttribute('data-bb-kbd')));
await ui.loc('button[aria-label="Merkelapper"]', { host: CARD, hostIndex: focusIdx }).click();
await page.waitForTimeout(400);
check('tag menu opens', (await ui.loc('.bb-pop').count()) === 1);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
check('Esc closes only the tag menu', (await ui.loc('.bb-pop').count()) === 0 && (await panel.count()) === 1);
// Regression: J and K kept moving the list behind the photo viewer.
await allPhotos.click().catch(() => {});
await page.waitForTimeout(800);
const inViewer = await page.locator('article[data-bb-kbd] a.sf-search-ad-link').first().getAttribute('id');
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
check('keys rest while the photo viewer is open', (await page.locator('article[data-bb-kbd] a.sf-search-ad-link').first().getAttribute('id')) === inViewer);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ---- Keyboard ----
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(600);
check('key card counts the homes you looked at', /Du har sett/.test(await ui.loc('.bb-keys', { host: OVER }).innerText()));
const keysOn = () => page.locator('article[data-bb-kbd] a.sf-search-ad-link').first().getAttribute('id');
let a = await keysOn();
// L toggles: start on a home not saved by the checks above.
for (let i = 0; i < 4 && (await store())[`listing:${a}`]; i++) {
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(600);
  a = await keysOn();
}
await page.keyboard.press('l');
await until(async () => (await store())[`listing:${a}`]);
check('L saves the home', !!(await store())[`listing:${a}`], `${a} ${Object.keys(await store()).filter((k) => k.startsWith('listing:')).join(' ')}`);
await page.keyboard.press('1');
await until(async () => (await store())[`listing:${a}`]?.tags?.includes('strong'));
check('1 sets the first tag', (await store())[`listing:${a}`]?.tags?.includes('strong'));
await page.keyboard.press('x');
await until(async () => (await store())[`listing:${a}`]?.rejected);
check('X rules the home out', !!(await store())[`listing:${a}`]?.rejected);
check('X moves on to the next home', (await keysOn()) !== a);
// Regression (Lars): after X the next home ended up almost off the top,
// because the scroll was measured before the ruled-out card folded.
const kbdTop = () => page.evaluate(() => {
  const art = document.querySelector('article[data-bb-kbd]');
  if (!art) return { top: -999 };
  const r = art.getBoundingClientRect();
  // Nothing of Finn's (its fixed top bar) covers the card's top edge.
  const hit = document.elementFromPoint(r.left + r.width / 2, Math.max(0, r.top) + 6);
  return { top: Math.round(r.top), clear: !!hit && (art.contains(hit) || !!hit.closest?.('[data-boligbok]')), h: innerHeight };
});
const inView = (p) => p.top >= 0 && p.top <= 160 && p.clear;
await page.waitForTimeout(1200);
let pos = await kbdTop();
check('after X the next home sits fully in view under Finn\'s bar', inView(pos), JSON.stringify(pos));
await page.keyboard.press('Control+z');
await until(async () => !(await store())[`listing:${a}`]?.rejected);
check('Ctrl+Z undoes it', !(await store())[`listing:${a}`]?.rejected);
for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp']) { await page.keyboard.press(k); await page.waitForTimeout(150); }
await page.waitForTimeout(1200);
pos = await kbdTop();
check('after Up the home sits in view under Finn\'s bar', inView(pos), JSON.stringify(pos));
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowUp'); await page.waitForTimeout(500); }
await page.waitForTimeout(800);
check('back on the ruled-out-then-restored home', (await keysOn()) === a);
await page.keyboard.press('x');
await until(async () => (await store())[`listing:${a}`]?.rejected);
await page.keyboard.press('z');
await until(async () => !(await store())[`listing:${a}`]?.rejected);
check('plain Z still undoes', !(await store())[`listing:${a}`]?.rejected);
await page.screenshot({ path: `${out}/keys.png` });

// ---- Compare tray ----
await page.keyboard.press('c');
await page.waitForTimeout(300);
const tray = ui.loc('.bb-tray', { host: OVER });
// textContent: the tray steps aside (hidden) while one of Finn's ads is under it.
check('C puts the home in the tray', /Én bolig valgt/.test(await tray.evaluate((el) => el.textContent).catch(() => '')), (await tray.innerText().catch((e) => 'no tray ' + e.message.slice(0, 60))) + ' kbd=' + (await keysOn().catch(() => '')));
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(500);
await page.keyboard.press('c');
await page.waitForTimeout(300);
await ui.loc('[data-bb-pick-btn]', { host: CARD, hostIndex: 8 }).click();
await page.waitForTimeout(300);
const trayText = await tray.evaluate((el) => el.textContent).catch(() => '');
check('tray holds three homes side by side', /Tre boliger side om side/.test(trayText), trayText.slice(0, 60));
check('tray marks a best value', (await ui.loc('.bb-tray .bb-best', { host: OVER }).count()) >= 1);
await page.screenshot({ path: `${out}/tray.png` });
// Regression: the quick look covered the tray's buttons.
await page.keyboard.press('ArrowDown'); // J lets go of the tray button clicked last
await page.waitForTimeout(400);
await page.keyboard.press(' ');
await page.waitForTimeout(900);
const pb2 = await boxOf(panel), tb = await boxOf(tray);
check('quick look stops above the tray', !!pb2 && !!tb && pb2[3] <= tb[1], `${pb2?.[3]} vs ${tb?.[1]}`);
await page.keyboard.press(' ');
await page.waitForTimeout(400);
// Regression: the tray sat on Finn's ads between result cards while scrolling.
let covered = 0, away = 0;
for (let y = 0; y < 9000; y += 200) {
  await page.evaluate((v) => scrollTo(0, v), y);
  await page.waitForTimeout(160);
  const b = await boxOf(tray);
  if (!b) away++;
  if ((await ads()).some((a) => hit(a, b))) covered++;
}
check('tray never covers a Finn ad while scrolling', covered === 0, `${covered} covered, stepped aside ${away} times`);
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(600);
const picked = await ui.loc('.bb-tray-name a', { host: OVER }).count();
const tabP = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
await ui.loc('.bb-tray button', { host: OVER, hasText: 'Åpne i oversikten' }).click();
const tab = await tabP;
await page.waitForTimeout(800);
check('Open in the book goes to Compare', !!tab && /#compare=\d+,\d+,\d+/.test(tab.url()), tab?.url());
const saved = Object.keys(await store()).filter((k) => k.startsWith('listing:')).length;
check('the picked homes are saved', saved >= picked, `${saved} saved, ${picked} picked`);
await ui.loc('.bb-tray button', { host: OVER, hasText: 'Tøm' }).click();
await page.waitForTimeout(300);
check('Clear empties the tray', (await tray.count()) === 0);

// ---- Viewing clash ----
const all = await store();
const withViewing = Object.values(all).find((l) => l?.facts?.viewings?.some((v) => new Date(v.start) > new Date()));
if (withViewing) {
  await sw.evaluate((f) => chrome.storage.local.set({ 'listing:900000001': f }), { ...withViewing, id: '900000001', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=900000001', facts: { ...withViewing.facts, address: 'Testveien 1, Oslo' }, calendar: withViewing.facts.viewings.map((v) => v.start), tags: [], note: '', rejected: undefined });
  await page.waitForTimeout(1200);
  const idx = await page.evaluate((id) => [...document.querySelectorAll('article:has(> [data-boligbok="card"])')].findIndex((a) => a.querySelector(`a.sf-search-ad-link[id="${id}"]`)), withViewing.id);
  const line = idx >= 0 ? await ui.loc('.bb-card-fit', { host: CARD, hostIndex: idx }).innerText().catch(() => '') : '(card not on page)';
  check('a viewing at the same time as a planned one shows a clash', /kolliderer med Testveien 1/.test(line), line.replace(/\n/g, ' | '));
} else check('a saved home with an upcoming viewing to test the clash with', false);

// ---- Next and previous keys: Up/Down by default, J/K as a setting ----
const arrowHome = () => page.locator('article[data-bb-kbd] a.sf-search-ad-link').first().getAttribute('id', { timeout: 1500 }).catch(() => null);
await page.mouse.click(5, 300);
for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(400);
check('no home has the keys after Esc', (await arrowHome()) === null);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(500);
const firstDown = await arrowHome();
check('Down arrow goes to a home right away', !!firstDown, String(firstDown));
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(500);
const secondDown = await arrowHome();
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(500);
check('Down and Up step from home to home', !!secondDown && secondDown !== firstDown && (await arrowHome()) === firstDown, `${firstDown} ${secondDown}`);
const keysText = async () => (await ui.loc('.bb-keys-list', { host: OVER }).innerText().catch(() => '')).replace(/\n/g, ' ');
check('the key card shows the arrows', /↓\s*↑/.test(await keysText()) && !/\bJ\s*K\b/.test(await keysText()), await keysText());
await page.keyboard.press('j');
await page.waitForTimeout(400);
check('J does nothing by default', (await arrowHome()) === firstDown);
// Choose J and K
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, skimKeys: 'jk' } });
});
await page.waitForTimeout(800);
check('with J and K chosen, the key card shows J and K', /J\s*K/.test(await keysText()) && !/↓/.test(await keysText()), await keysText());
await page.keyboard.press('j');
await page.waitForTimeout(500);
const jId = await arrowHome();
check('with J and K chosen, J moves', !!jId && jId !== firstDown, String(jId));
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(500);
check('with J and K chosen, Down arrow no longer moves', (await arrowHome()) === jId);
await page.keyboard.press('k');
await page.waitForTimeout(500);
check('with J and K chosen, K moves back', (await arrowHome()) === firstDown);
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, skimKeys: 'arrows' } });
});
await page.waitForTimeout(500);

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
