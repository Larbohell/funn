// Cards Finn draws with two photos side by side can be shown as a regular
// card. Production build, real mouse. Checks: the toggle shows over either
// photo; one click makes the card one photo as wide as a regular card's,
// sharp, remembered for that home; photo arrows and the counter still work;
// after a reload the card is regular from the very first frame, with no
// error from Finn's page; back to two photos restores Finn's own; nothing
// scrolls sideways and the cards above don't move. Also the card bar order.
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
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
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
const store = () => sw.evaluate(() => chrome.storage.local.get(null));

// Records, from the first frame on, whether the watched home's card is laid
// out as a regular card (its second photo box not drawn).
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
  art(id).evaluate((a) => [...a.querySelectorAll(':scope > div:has(> img)')].map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), shown: b.getClientRects().length > 0 }; }));
const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, autoCheckAsked: true, locale: 'nb' } }));
await load();

// ---- Card bar order (Lars): Forhåndsvis, Lagre, Sammenlign, Merkelapper, Notat, Visning, Velg bort
const labels = await ui.loc('.bb-card-tools', { host: '[data-boligbok="card"]' }).first().evaluate((el) => [...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')));
const want = ['Forhåndsvis', 'Lagre', 'Sammenlign', 'Merkelapper', 'Notat'];
check('card bar starts Forhåndsvis, Lagre, Sammenlign, Merkelapper, Notat', want.every((w, i) => (labels[i] || '').startsWith(w)), labels.join(' | '));
check('rule-out cross stays last', /Ikke interessert|Velg bort/i.test(labels.at(-1) || ''), labels.at(-1));

// ---- Find a two-photo card
const twinId = await page.evaluate(() => {
  for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])')) {
    if (a.querySelectorAll(':scope > div:has(> img)').length > 1) return (a.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') || '').match(/finnkode=(\d+)/)?.[1];
  }
});
const singleW = await page.evaluate(() => {
  for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])')) {
    const b = a.querySelectorAll(':scope > div:has(> img)');
    if (b.length === 1 && !a.querySelector('.sf-ad-carousel-desktop-wrapper')) return Math.round(b[0].getBoundingClientRect().width);
  }
});
if (!twinId) {
  console.log('FAIL no two-photo card on this search');
  process.exit(1);
}
console.log(`two-photo card ${twinId}, regular photo width ${singleW}`);
const before = await boxes(twinId);
check('two photos side by side to start with', before.length === 2 && before.every((b) => b.shown), JSON.stringify(before));

// The cards above the twin card, to prove they don't move.
const aboveY = () => art(twinId).evaluate((a) => { const prev = a.parentElement?.previousElementSibling ?? a.previousElementSibling; return prev ? Math.round(prev.getBoundingClientRect().top + scrollY) : null; });

// ---- Hover the second photo: the toggle shows
await art(twinId).scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
const b2 = (await boxes(twinId))[1];
await page.mouse.move(b2.x + b2.w / 2, b2.y + b2.h / 2);
await page.waitForTimeout(600);
const toggle = ui.loc('[data-bb-wide-btn]', { host: photoHost(twinId) });
await until(() => toggle.count(), 4000);
const vis = await toggle.evaluate((b) => getComputedStyle(b).opacity).catch(() => '0');
check('toggle shows over the second photo too', vis === '1', `opacity ${vis}`);
check('toggle says "Vis som vanlig kort"', (await toggle.getAttribute('aria-label').catch(() => '')) === 'Vis som vanlig kort');
const tb = await toggle.boundingBox();
check('toggle sits top left in the first photo', tb && tb.x - before[0].x < 30 && tb.y - before[0].y < 30, JSON.stringify(tb));
await art(twinId).screenshot({ path: `${out}/twin-hover.png` });

// ---- Widen
const y0 = await aboveY();
const docY0 = await art(twinId).evaluate((a) => Math.round(a.getBoundingClientRect().top + scrollY));
await toggle.click();
await page.waitForTimeout(800);
const after = await boxes(twinId);
check('one photo after the click', after.filter((b) => b.shown).length === 1, JSON.stringify(after));
check('the photo is as wide as a regular card\'s', Math.abs(after[0].w - singleW) <= 2, `${after[0].w} vs ${singleW}`);
check('and 16:9 like theirs', Math.abs(after[0].h - Math.round(singleW * 9 / 16)) <= 3, `${after[0].h}`);
check('remembered for that home', (await store()).wideCards?.includes(twinId), JSON.stringify((await store()).wideCards));
check('nothing scrolls sideways', !(await sideways()));
check('cards above did not move', (await aboveY()) === y0, `${y0} -> ${await aboveY()}`);
check('the card itself did not move', (await art(twinId).evaluate((a) => Math.round(a.getBoundingClientRect().top + scrollY))) === docY0);
const sizes = await art(twinId).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'));
check('Finn\'s photo gets the regular card sizes, so it is sharp', /625px/.test(sizes || ''), sizes);
await page.waitForTimeout(1500);
const cur = await art(twinId).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').currentSrc);
check('a large enough file is drawn', /\/(640|960)w\//.test(cur), cur);
check('toggle now says "Vis to bilder igjen"', (await toggle.getAttribute('aria-label').catch(() => '')) === 'Vis to bilder igjen');
await art(twinId).screenshot({ path: `${out}/wide.png` });

// ---- Arrows still step and fill the wide photo
const a0 = (await boxes(twinId))[0];
await page.mouse.move(a0.x + a0.w / 2, a0.y + a0.h / 2);
await page.waitForTimeout(500);
await ui.loc('.bb-cp-next', { host: photoHost(twinId) }).click();
const img = await until(() => ui.loc('.bb-cp-img', { host: photoHost(twinId) }).boundingBox(), 10000);
check('next arrow shows another photo, filling the wide photo', img && Math.abs(img.width - a0.w) <= 2 && Math.abs(img.height - a0.h) <= 2, JSON.stringify(img));
const count = await ui.loc('.bb-cp-all', { host: photoHost(twinId) }).innerText().catch(() => '');
check('counter shows "2 av N"', /^2 av \d+/.test(count.trim()), count);
const imgSizes = await ui.loc('.bb-cp-img', { host: photoHost(twinId) }).getAttribute('sizes').catch(() => '');
check('our photo uses the regular card sizes too', /625px/.test(imgSizes || ''), imgSizes);
await art(twinId).screenshot({ path: `${out}/wide-stepped.png` });

// ---- Reload: regular from the first frame
await page.evaluate((id) => sessionStorage.setItem('bb-watch', id), twinId);
errors.length = 0;
await load();
const first = await page.evaluate(() => window.__bbFirst);
check('after a reload the card is regular from the first frame', first && first.twoDrawn === false, JSON.stringify(first));
check('no error from Finn\'s page (hydration)', errors.length === 0, errors.join(' | ').slice(0, 300));
const reloaded = await boxes(twinId);
check('still one wide photo after the page settles', reloaded.filter((b) => b.shown).length === 1 && Math.abs(reloaded[0].w - singleW) <= 2, JSON.stringify(reloaded));
await page.evaluate(() => sessionStorage.removeItem('bb-watch'));

// ---- Back to two photos
await art(twinId).scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
const r0 = (await boxes(twinId))[0];
await page.mouse.move(r0.x + r0.w / 2, r0.y + r0.h / 2);
await page.waitForTimeout(600);
await toggle.click();
await page.waitForTimeout(800);
const back = await boxes(twinId);
check('back to two photos side by side', back.length === 2 && back.every((b) => b.shown) && Math.abs(back[0].w - before[0].w) <= 2, JSON.stringify(back));
check('forgotten for that home', !(await store()).wideCards?.includes(twinId));
const sizesBack = await art(twinId).evaluate((a) => a.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'));
check('Finn\'s own sizes are back', /310px/.test(sizesBack || ''), sizesBack);
check('nothing scrolls sideways', !(await sideways()));

// ---- Keyboard: the toggle is reachable and works with Enter
await toggle.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
check('Enter on the focused toggle widens too', (await boxes(twinId)).filter((b) => b.shown).length === 1);
await toggle.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(600);

// ---- Regular cards get no toggle
const plainId = await page.evaluate(() => {
  for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])')) if (a.querySelectorAll(':scope > div:has(> img)').length === 1 && !a.querySelector('.sf-ad-carousel-desktop-wrapper')) return (a.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') || '').match(/finnkode=(\d+)/)?.[1];
});
if (plainId) {
  await art(plainId).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const p = (await boxes(plainId))[0];
  await page.mouse.move(p.x + p.w / 2, p.y + p.h / 2);
  await page.waitForTimeout(600);
  check('a regular card has no toggle', (await ui.loc('[data-bb-wide-btn]', { host: photoHost(plainId) }).count()) === 0);
}

check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 300));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
