// Photo arrows inside search cards in a real Firefox, on the STORE build
// (closed shadow roots), against live finn.no, with real mouse moves, clicks
// and key presses. Our roots are closed and BiDi can't look inside, so this
// checks what a user sees and what goes over the network: the photo changes
// (screenshots differ), the page doesn't navigate, and only the pressed
// card's listing page and photos are fetched.
//
//   npx wxt build -b firefox && npm i --no-save puppeteer-core@24
//   FIREFOX=/path/to/firefox node e2e/firefox-card-photos.mjs
//
// Network is read from Firefox's own HTTP log (content-script fetches are
// not visible to the page), see [[boligbok-overlay-testing]] in project notes.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(process.env.PPTR ? resolve(process.env.PPTR, 'x.js') : import.meta.url);
const puppeteer = req('puppeteer-core');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const out = resolve('e2e/out/firefox-card-photos');
mkdirSync(out, { recursive: true });
const logDir = resolve(out, 'httplog');
rmSync(logDir, { recursive: true, force: true });
mkdirSync(logDir, { recursive: true });

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: process.env.FIREFOX ?? 'firefox',
  headless: true,
  defaultViewport: { width: 1440, height: 900 },
  env: { ...process.env, MOZ_LOG: 'nsHttp:3,sync', MOZ_LOG_FILE: resolve(logDir, 'log') },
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
/** Every https URL Firefox asked for since the log began (parent and child processes). */
const requested = () => {
  const urls = new Set();
  for (const f of readdirSync(logDir)) {
    const text = readFileSync(resolve(logDir, f), 'utf8');
    for (const m of text.matchAll(/uri=(https:\/\/[^\s]+)/g)) urls.add(m[1]);
  }
  return [...urls];
};
const listingReads = () => requested().filter((u) => /\/realestate\/[a-z]+\/ad\.html\?finnkode=\d+$/.test(u)).map((u) => u.match(/finnkode=(\d+)/)[1]);
const pathOf = (id) => `/${id.slice(0, -6)}/${id.slice(-6, -3)}/${id.slice(-3)}_`;
const photosOf = (id) => new Set(requested().filter((u) => u.includes('images.finncdn.no') && u.includes(pathOf(id))).map((u) => u.split('/').pop()));

try {
  await browser.installExtension(ext);
  await sleep(2500);
  const page = (await browser.pages())[0];
  for (const p of (await browser.pages()).slice(1)) await p.close();
  await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'load' });
  await sleep(4000);
  // Finn's cookie dialog takes every pointer event; take it away.
  await page.evaluate(() => {
    document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove());
    for (const el of [document.documentElement, document.body]) {
      el.classList.remove('sp-message-open');
      el.style.overflow = '';
      el.style.position = '';
    }
  });
  await sleep(2500);
  check('card controls are on the cards', (await page.$$('[data-boligbok="card"]')).length > 10);
  const readsAtStart = listingReads().length;

  // Third card or later with one photo: a card showing two photos side by
  // side has both fetched by Finn, which the hover check would count.
  const n = await page.evaluate(() => {
    const as = [...document.querySelectorAll('article:has(> [data-boligbok="card"])')];
    const i = as.findIndex((a, i) => i >= 2 && a.querySelectorAll('img:not([alt*="logo" i])').length === 1);
    return i < 0 ? 2 : i;
  });
  const box = async () =>
    page.evaluate((i) => {
      const a = document.querySelectorAll('article:has(> [data-boligbok="card"])')[i];
      const img = [...a.querySelectorAll('img')].find((x) => !/logo/i.test(x.alt));
      const r = img.parentElement.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, id: (a.querySelector('a.sf-search-ad-link').id.match(/\d+/) || [])[0] };
    }, n);
  await page.evaluate((i) => document.querySelectorAll('article:has(> [data-boligbok="card"])')[i].scrollIntoView({ block: 'center' }), n);
  await sleep(1000);
  const b = await box();
  // Puppeteer's clip is measured from the top of the document.
  const sy = await page.evaluate(() => scrollY);
  const clip = { x: Math.round(b.x), y: Math.round(b.y + sy), width: Math.round(b.w), height: Math.round(b.h) };
  const shot = async (name) => Buffer.from(await page.screenshot({ path: `${out}/${name}.png`, clip })).toString('base64');
  const plain = await shot('0-before-hover');
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2, { steps: 4 });
  await sleep(500);
  check('hovering the photo sets up arrows in that card', await page.evaluate((id) => !!document.querySelector(`[data-boligbok="photo"][data-id="${id}"]`), b.id));
  const hovered = await shot('1-hover');
  check('arrows show on hover', hovered !== plain);
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  check('no sideways scroll', sw[0] <= sw[1], sw.join('/'));
  await sleep(500);
  check('nothing read on hover', listingReads().length === readsAtStart, listingReads().join(' '));
  check('no extra photos of the home on hover', photosOf(b.id).size <= 1, [...photosOf(b.id)].join(' '));

  const url0 = page.url();
  // Next arrow: 36 px disc, 12 px in from the right edge, centred.
  await page.mouse.click(b.x + b.w - 12 - 18, b.y + b.h / 2);
  await sleep(3500);
  // Shots are compared with the pointer in the middle, so a hovered arrow doesn't count as a change.
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await sleep(300);
  const second = await shot('2-after-next');
  check('first press changes the photo', second !== hovered);
  check('pressing the arrow does not open the listing', page.url() === url0);
  const reads = listingReads().slice(readsAtStart);
  check('first press reads only this home', reads.length === 1 && reads[0] === b.id, reads.join(' '));
  check('the next photos of this home are fetched ahead', photosOf(b.id).size >= 3, String(photosOf(b.id).size));

  await page.mouse.click(b.x + b.w - 12 - 18, b.y + b.h / 2);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await sleep(800);
  const third = await shot('3-after-next-again');
  check('second press changes the photo again', third !== second);
  check('second press reads nothing more', listingReads().slice(readsAtStart).length === 1);
  await page.mouse.click(b.x + 12 + 18, b.y + b.h / 2);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await sleep(800);
  check('the back arrow goes back to the photo before', (await shot('4-after-prev')) === second);

  // Keys: J moves to a card, the right arrow key steps its photo.
  await page.mouse.click(5, 400);
  const before = listingReads().length;
  await page.keyboard.press('ArrowDown');
  await sleep(500);
  const kbd = await page.evaluate(() => (document.querySelector('article[data-bb-kbd] a.sf-search-ad-link')?.id.match(/\d+/) || [])[0]);
  await page.keyboard.press('ArrowRight');
  await sleep(3500);
  // A home already read (this one may be the card pressed above) is not read again.
  const keyed = listingReads().slice(before);
  check('right arrow key reads only the keyed card, once', keyed.every((c) => c === kbd) && (keyed.length === 1 || listingReads().slice(0, before).includes(kbd)), `${keyed.join()} vs ${kbd}`);
  check('the keyed card gets photo arrows', await page.evaluate((id) => !!document.querySelector(`[data-boligbok="photo"][data-id="${id}"]`), kbd));
  await page.keyboard.press('Escape');

  // A click on the photo opens the photo viewer; the text under it opens the listing.
  await page.evaluate((i) => document.querySelectorAll('article:has(> [data-boligbok="card"])')[i].scrollIntoView({ block: 'center' }), n);
  await sleep(800);
  const b2 = await box();
  await page.mouse.move(b2.x + b2.w / 2, b2.y + b2.h / 3, { steps: 3 });
  await sleep(300);
  const cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [b2.x + b2.w / 2, b2.y + b2.h / 3]);
  check('the pointer is a magnifier over the photo', cursor === 'zoom-in', cursor);
  const url1 = page.url();
  const y0 = await page.evaluate(() => scrollY);
  const pageShot = async () => Buffer.from(await page.screenshot()).toString('base64');
  const beforeViewer = await pageShot();
  await page.mouse.click(b2.x + b2.w / 2, b2.y + b2.h / 3);
  await sleep(1500);
  const y1 = await page.evaluate(() => scrollY);
  // The viewer's root is closed to us: judge by what is on screen.
  check('a click on the photo opens the photo viewer', (await pageShot()) !== beforeViewer);
  check('…and does not open the listing', page.url() === url1, page.url());
  await page.screenshot({ path: `${out}/5-viewer.png` });
  // One Escape closes it (Lars 2026-11-20): no stop at the all-photos grid,
  // also after stepping on with the arrow key.
  await page.keyboard.press('ArrowRight');
  await sleep(500);
  check('the right arrow key steps the photo in the viewer', (await pageShot()) !== Buffer.from(readFileSync(`${out}/5-viewer.png`)).toString('base64'));
  await page.keyboard.press('Escape');
  await sleep(600);
  check('one Escape closes the viewer', (await pageShot()) === beforeViewer);
  const y2 = await page.evaluate(() => scrollY);
  check('the list stays where it was under the viewer and after it', y1 === y0 && y2 === y0, `${y0} -> ${y1} -> ${y2}`);
  const title = await page.evaluate((i) => {
    const r = document.querySelectorAll('article:has(> [data-boligbok="card"])')[i].querySelector('h2').getBoundingClientRect();
    return { x: r.left + 40, y: r.top + r.height / 2 };
  }, n);
  await Promise.all([page.waitForNavigation({ timeout: 10000 }).catch(() => {}), page.mouse.click(title.x, title.y)]);
  check('a click on the title opens the listing', page.url().includes(b2.id), page.url());
} catch (e) {
  failed++;
  console.log('FAIL crashed:', e.stack);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
