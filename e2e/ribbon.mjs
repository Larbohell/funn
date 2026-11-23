// The Funn ribbon on search pages: the way into the overview for people who
// never pinned the toolbar button (Lars, 2026-11-23). Production build, real
// clicks, live finn.no.
// Usage: node e2e/ribbon.mjs   EXT=<dir> for another build.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out/ribbon');
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  ignoreDefaultArgs: ['--hide-scrollbars'],
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await sw.evaluate(seedBook, [12]);
await sw.evaluate(async () => {
  const s = (await chrome.storage.local.get('settings')).settings ?? {};
  await chrome.storage.local.set({ settings: { ...s, locale: 'nb', guideDone: true, twinPhotos: 'two', calendarAsked: true, watchAsked: true, autoCheckAsked: true } });
});
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) await p.close().catch(() => {});
const saved = () => sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k, l]) => k.startsWith('listing:') && !l.rejected).length);

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => /chrome-extension:/.test(e.stack ?? '') && errors.push(String(e)));
const ui = await closedUI(page);
const ribbon = ui.loc('button.bb-ribbon--book', { host: '[data-boligbok="overlay"]' });

async function load(url = 'https://www.finn.no/realestate/homes/search.html') {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    document.querySelectorAll('[id^=sp_message_container]').forEach((n) => n.remove());
    for (const e of [document.documentElement, document.body]) e.classList.remove('sp-message-open');
  });
  await page.waitForTimeout(1800);
}
const results = () =>
  page.evaluate(() => {
    let g = document.querySelector('.sf-result-list')?.parentElement;
    while (g && getComputedStyle(g).display !== 'grid') g = g.parentElement;
    const r = g?.getBoundingClientRect();
    return r && { right: r.right, left: r.left };
  });
const topBar = () =>
  page.evaluate(() => {
    const visit = (root) => {
      for (const el of root.elementsFromPoint(8, 2)) {
        for (let n = el; n; n = n.parentElement) if (getComputedStyle(n).position === 'fixed' && n.getBoundingClientRect().top <= 1) return n.getBoundingClientRect().bottom;
        if (el.shadowRoot) { const v = visit(el.shadowRoot); if (v) return v; }
      }
      return 0;
    };
    return Math.round(visit(document));
  });
const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

await load();
const want = await saved();
check('the ribbon hangs on the search page', (await ribbon.count()) === 1);
const text = (await ribbon.innerText()).replace(/\s+/g, ' ').trim();
check('it says Funn and the number of saved homes', text === `Funn ${want}`, `${text} / ${want}`);
let box = await ribbon.boundingBox();
const res = await results();
check('it hangs right under Finn\'s top bar', box && Math.abs(box.y - (await topBar())) <= 1, `${box?.y} vs ${await topBar()}`);
check('it stays clear of the results', box && box.x >= res.right + 12, `${box?.x} vs ${res.right}`);
check('it sits inside the window', box && box.x + box.width <= 1440 - 12);
check('no native title tooltip', (await ribbon.getAttribute('title')) === null);
check('it has an accessible name', /^Åpne oversikten\. Ti lagrede boliger$/.test(await ribbon.getAttribute('aria-label')), await ribbon.getAttribute('aria-label'));
check('nothing scrolls sideways', !(await sideways()));
await page.screenshot({ path: `${out}/top.png` });

// Our own hover note, saying what is there.
await ribbon.hover();
await page.waitForTimeout(900);
const tip = ui.loc('.bb-tip.is-on', { host: '[data-boligbok="tips"]' });
const tipText = (await tip.count()) ? await tip.innerText() : '';
check('hover shows our note: open the overview, ten saved homes', tipText.includes('Åpne oversikten') && tipText.includes('Ti boliger du har lagret'), tipText.replace(/\n/g, ' | '));
await page.mouse.move(700, 600);

// Scrolling: it stays where it is.
await page.mouse.wheel(0, 1800);
await page.waitForTimeout(900);
const after = await ribbon.boundingBox();
check('it stays put while the page scrolls', after && Math.abs(after.y - (await topBar())) <= 1 && Math.abs(after.x - box.x) < 0.5);
const cardHit = await page.evaluate(([x, y]) => {
  const el = document.elementFromPoint(x, y);
  return el?.closest('article') ? 'card' : el?.closest('[data-boligbok]') ? 'ours' : el?.tagName;
}, [after.x + after.width / 2, after.y + after.height / 2]);
check('only our ribbon is under it, no result card', cardHit === 'ours', cardHit);
await page.screenshot({ path: `${out}/scrolled.png` });

// Saving a home from its card bar counts it at once.
const bar = ui.loc('.bb-card', { host: '[data-boligbok="card"]', hostIndex: 0 });
await bar.loc('button[aria-label="Lagre"]').click();
await page.waitForTimeout(1500);
const t2 = (await ribbon.innerText()).replace(/\s+/g, ' ').trim();
check('saving a home counts it on the ribbon', t2 === `Funn ${want + 1}`, t2);

// A click opens the overview.
const [book] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), ribbon.click()]);
if (book) await book.waitForLoadState('domcontentloaded').catch(() => {});
check('a click opens the overview', !!book && book.url().startsWith(`chrome-extension://${extId}/dashboard.html`), book?.url());
// Clicking again goes back to that tab instead of opening another.
await page.bringToFront();
const pagesBefore = ctx.pages().length;
await ribbon.click();
await page.waitForTimeout(1200);
check('a second click reuses the overview tab', ctx.pages().length === pagesBefore);
await book?.close();

// Nothing saved: just the name, and the note says what will gather there.
await sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith('listing:'))); });
await page.waitForTimeout(1500);
const t0 = (await ribbon.innerText()).replace(/\s+/g, ' ').trim();
check('with nothing saved it just says Funn', t0 === 'Funn', t0);
await sw.evaluate(seedBook, [12]);
await page.waitForTimeout(1500);

// Rentals too.
await load('https://www.finn.no/realestate/lettings/search.html');
check('the ribbon hangs on the rental search too', (await ribbon.innerText().catch(() => '')).replace(/\s+/g, ' ').trim() === `Funn ${await saved()}`, await ribbon.innerText().catch((e) => String(e).slice(0, 80)));

// Narrow windows: no room right of the results, so no ribbon over Finn.
for (const w of [1280, 1100, 1000]) {
  await page.setViewportSize({ width: w, height: 850 });
  await page.waitForTimeout(700);
  const r = await results();
  const b = await ribbon.boundingBox();
  const shown = !!b && b.width > 0;
  const roomy = !!r && w - r.right >= 38 + 18 + 12;
  check(`${w}px: ${roomy ? 'shown, clear of the results' : 'stays away'}`, roomy ? shown && b.x >= r.right + 12 : !shown, `results right ${r?.right}, ribbon ${b?.x}`);
  check(`${w}px: nothing scrolls sideways`, !(await sideways()));
}

check('no errors from our code', errors.length === 0, errors.slice(0, 2).join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
