// Two-photo cards shown as a regular card, in a real Firefox on the STORE
// build against live finn.no, with real mouse moves and clicks. Our roots are
// closed, so the toggle is clicked where it is drawn (top left of the first
// photo) and judged by Finn's card layout, which the page can see.
//
//   npx wxt build -b firefox && npm i --no-save puppeteer-core@24
//   FIREFOX=/path/to/firefox node e2e/firefox-wide-cards.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(process.env.PPTR ? resolve(process.env.PPTR, 'x.js') : import.meta.url);
const puppeteer = req('puppeteer-core');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const out = resolve('e2e/out/firefox-wide-cards');
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: process.env.FIREFOX ?? 'firefox',
  headless: true,
  defaultViewport: { width: 1440, height: 900 },
  extraPrefsFirefox: {
    'extensions.originControls.grantByDefault': true,
    'intl.accept_languages': 'nb-NO, nb, no, en',
    'intl.locale.requested': 'nb-NO,en-US',
  },
});
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${String(detail).slice(0, 300)})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  await browser.installExtension(ext);
  await sleep(2500);
  const page = (await browser.pages())[0];
  for (const p of (await browser.pages()).slice(1)) await p.close();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)));
  page.on('console', (m) => m.type() === 'error' && /#418|hydrat/i.test(m.text()) && errors.push(m.text()));
  // From the first frame on: is the watched home's card drawn with two photos?
  await page.evaluateOnNewDocument(() => {
    const want = sessionStorage.getItem('bb-watch');
    if (!want) return;
    const tick = () => {
      const a = document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${want}"]`)?.parentElement;
      if (a) {
        const boxes = a.querySelectorAll(':scope > div:has(> img)');
        window.__bbFirst ??= { twoDrawn: boxes.length > 1 && boxes[1].getClientRects().length > 0 };
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const load = async () => {
    await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'load' });
    await sleep(4000);
    await page.evaluate(() => {
      document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove());
      for (const el of [document.documentElement, document.body]) {
        el.classList.remove('sp-message-open');
        el.style.overflow = '';
        el.style.position = '';
      }
    });
    await sleep(2000);
  };
  await load();
  check('card controls are on the cards', (await page.$$('[data-boligbok="card"]')).length > 10);

  const id = await page.evaluate(() => {
    for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])'))
      if (a.querySelectorAll(':scope > div:has(> img)').length > 1) return (a.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') || '').match(/finnkode=(\d+)/)?.[1];
  });
  const singleW = await page.evaluate(() => {
    for (const a of document.querySelectorAll('article:has(> [data-boligbok="card"])')) {
      const b = a.querySelectorAll(':scope > div:has(> img)');
      if (b.length === 1 && !a.querySelector('.sf-ad-carousel-desktop-wrapper')) return Math.round(b[0].getBoundingClientRect().width);
    }
  });
  if (!id) throw new Error('no two-photo card on this search');
  const boxes = () =>
    page.evaluate((id) => {
      const a = document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement;
      return [...a.querySelectorAll(':scope > div:has(> img)')].map((b) => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: Math.round(r.width), h: Math.round(r.height), shown: b.getClientRects().length > 0 }; });
    }, id);
  const center = () => page.evaluate((id) => document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement.scrollIntoView({ block: 'center' }), id);
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  await center();
  await sleep(800);
  const two = await boxes();
  check('two photos side by side to start with', two.length === 2 && two.every((b) => b.shown), JSON.stringify(two));
  // Hover the second photo, then click where the toggle is drawn (32 px disc, 12 px in).
  await page.mouse.move(two[1].x + two[1].w / 2, two[1].y + two[1].h / 2, { steps: 4 });
  await sleep(600);
  const url0 = page.url();
  await page.mouse.move(two[0].x + 28, two[0].y + 28, { steps: 3 });
  await sleep(300);
  await page.mouse.click(two[0].x + 28, two[0].y + 28);
  await sleep(900);
  const wide = await boxes();
  check('the toggle makes it one photo', wide.filter((b) => b.shown).length === 1, JSON.stringify(wide));
  check('as wide as a regular card\'s photo', Math.abs(wide[0].w - singleW) <= 2, `${wide[0].w} vs ${singleW}`);
  check('the click did not open the listing', page.url() === url0, page.url());
  check('nothing scrolls sideways', !(await sideways()));
  const sizes = await page.evaluate((id) => document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'), id);
  check('Finn\'s photo gets the regular card sizes', /625px/.test(sizes || ''), sizes);
  const sy = await page.evaluate(() => scrollY);
  await page.screenshot({ path: `${out}/wide.png`, clip: { x: Math.round(wide[0].x), y: Math.round(wide[0].y + sy), width: wide[0].w, height: wide[0].h } });

  // Next arrow on the wide photo changes it.
  await page.mouse.move(wide[0].x + wide[0].w / 2, wide[0].y + wide[0].h / 2);
  await sleep(400);
  const clip = { x: Math.round(wide[0].x), y: Math.round(wide[0].y + sy), width: wide[0].w, height: wide[0].h };
  const shot = async () => Buffer.from(await page.screenshot({ clip })).toString('base64');
  const s0 = await shot();
  await page.mouse.click(wide[0].x + wide[0].w - 30, wide[0].y + wide[0].h / 2);
  await sleep(3500);
  await page.mouse.move(wide[0].x + wide[0].w / 2, wide[0].y + wide[0].h / 2);
  await sleep(300);
  check('the next arrow still steps the photo', (await shot()) !== s0);
  check('…without opening the listing', page.url() === url0);

  // Reload: regular from the first frame, no hydration error.
  await page.evaluate((id) => sessionStorage.setItem('bb-watch', id), id);
  errors.length = 0;
  await load();
  const first = await page.evaluate(() => window.__bbFirst);
  check('after a reload the card is regular from the first frame', first && first.twoDrawn === false, JSON.stringify(first));
  check('no error from Finn\'s page', errors.length === 0, errors.join(' | '));
  await page.evaluate(() => sessionStorage.removeItem('bb-watch'));

  // Back to two photos.
  await center();
  await sleep(800);
  const w2 = await boxes();
  check('still one wide photo after the reload', w2.filter((b) => b.shown).length === 1 && Math.abs(w2[0].w - singleW) <= 2, JSON.stringify(w2));
  await page.mouse.move(w2[0].x + w2[0].w / 2, w2[0].y + w2[0].h / 2, { steps: 4 });
  await sleep(500);
  await page.mouse.move(w2[0].x + 28, w2[0].y + 28, { steps: 2 });
  await sleep(300);
  await page.mouse.click(w2[0].x + 28, w2[0].y + 28);
  await sleep(900);
  const back = await boxes();
  check('the toggle brings two photos back', back.length === 2 && back.every((b) => b.shown) && Math.abs(back[0].w - two[0].w) <= 2, JSON.stringify(back));
  const sizesBack = await page.evaluate((id) => document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement.querySelector(':scope > div:has(> img) > img').getAttribute('sizes'), id);
  check('Finn\'s own sizes are back', /310px/.test(sizesBack || ''), sizesBack);
  check('nothing scrolls sideways', !(await sideways()));
} catch (e) {
  failed++;
  console.log('FAIL crashed:', e.stack);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
