// Guard: Funn never gives Finn's pages a sideways scrollbar they don't
// already have. Each page is loaded without and with the extension at several
// window widths; with the extension, the page may not be wider than without.
//
//   npm run build && node e2e/sideways.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const SEARCHES = [
  ['buy search', 'https://www.finn.no/realestate/homes/search.html?location=0.20061'],
  ['rent search', 'https://www.finn.no/realestate/lettings/search.html?location=0.20061'],
  ['nybygg search', 'https://www.finn.no/realestate/newbuildings/search.html?location=2.22042.20179.20708'],
  ['nybygg search Oslo', 'https://www.finn.no/realestate/newbuildings/search.html?location=0.20061'],
];
const WIDTHS = (process.env.WIDTHS ?? '1024,1280,1440,1920').split(',').map(Number);
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};

async function open(withExt, width) {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    // Real scrollbars that take room, as on Windows or a Mac set to always
    // show them: that's where a too-wide element turns into a scrollbar.
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: withExt ? [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] : [],
    viewport: { width, height: 900 },
    locale: 'nb-NO',
  });
  if (withExt) {
    const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    await sw.evaluate(() => chrome.storage.local.set({ settings: { guideDone: true, twinPhotos: 'two', calendarAsked: true } }));
    await new Promise((r) => setTimeout(r, 800));
    for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
  }
  return ctx;
}

/** How far the page reaches past the window, and what sticks out furthest. */
async function measure(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(2500);
  // Visit the listings too: open the first result's page.
  return page.evaluate(() => {
    const d = document.documentElement;
    const cw = d.clientWidth;
    // Finn's own ad slots load at random and its right-hand skyscraper can
    // stick out of a window around 1360 px wide with or without us, so the
    // comparison leaves ads out and looks at everything else.
    const AD = 'advt-component, .advt-placement-item, [id^="google_ads"], .banners__sticky-container, iframe';
    let far = cw, worst = '';
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest(AD)) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // Skip what a parent clips (carousels hold their slides off to the side).
      let clipped = false;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const o = getComputedStyle(n);
        if (/(hidden|clip|auto|scroll)/.test(o.overflowX) && n.getBoundingClientRect().right <= cw + 0.5) { clipped = true; break; }
      }
      if (clipped) continue;
      if (r.right > far + 0.5) { far = r.right; worst = `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}${el.getAttribute('data-boligbok') ? ` [boligbok ${el.getAttribute('data-boligbok')}]` : ''} right=${Math.round(r.right)}`; }
    }
    const first = document.querySelector('article a[href*="finnkode"], a.sf-search-ad-link, article a[href*="/ad"]');
    return { over: Math.round(far - cw), page: d.scrollWidth - cw, worst, first: first?.href };
  });
}

for (const width of WIDTHS) {
  const plain = await open(false, width);
  const withExt = await open(true, width);
  const pp = plain.pages()[0] ?? (await plain.newPage());
  const pe = withExt.pages()[0] ?? (await withExt.newPage());
  for (const [name, url] of SEARCHES) {
    const a = await measure(pp, url);
    const b = await measure(pe, url);
    check(`${width}px ${name}: no extra sideways scroll`, b.over <= Math.max(0, a.over), `without ${a.over}px, with ${b.over}px ${b.worst}; whole page ${a.page}/${b.page}px`);
    if (a.first) {
      const la = await measure(pp, a.first);
      const lb = await measure(pe, a.first);
      check(`${width}px ${name} → listing: no extra sideways scroll`, lb.over <= Math.max(0, la.over), `without ${la.over}px, with ${lb.over}px ${lb.worst}; whole page ${la.page}/${lb.page}px`);
    }
  }
  await plain.close();
  await withExt.close();
}
console.log(failed ? `${failed} FAILED` : 'no sideways scroll added anywhere');
process.exit(failed ? 1 : 0);
