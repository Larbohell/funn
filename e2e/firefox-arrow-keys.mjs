// Arrow keys in a real Firefox, STORE build, live finn.no, real key presses:
// Up/Down skim homes and Left/Right step photos whenever focus isn't in a
// text field or one of Finn's lists, and never scroll the page, also with
// focus left on a filter checkbox and on a page a wide ad made wider than
// the window. Chrome twin: e2e/arrow-keys.mjs.
//
//   npx wxt build -b firefox && PPTR=<dir with puppeteer-core@24> FIREFOX=<firefox> node e2e/firefox-arrow-keys.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(process.env.PPTR ? resolve(process.env.PPTR, 'x.js') : import.meta.url);
const puppeteer = req('puppeteer-core');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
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
  const search = async () => {
    await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'load' });
    await sleep(4000);
    await page.evaluate(() => {
      document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove());
      for (const el of [document.documentElement, document.body]) {
        el.classList.remove('sp-message-open');
        el.style.overflow = '';
        el.style.position = '';
      }
      window.__keys = [];
      window.addEventListener('keydown', (e) => setTimeout(() => window.__keys.push({ prevented: e.defaultPrevented })), true);
    });
    await sleep(2500);
  };
  const kbd = () => page.evaluate(() => document.querySelector('article[data-bb-kbd] a.sf-search-ad-link')?.id ?? '');
  const press = async (key) => {
    await page.evaluate(() => (window.__keys = []));
    const before = await page.evaluate(() => [scrollX, scrollY]);
    await page.keyboard.press(key);
    await sleep(150);
    const rec = (await page.evaluate(() => window.__keys))[0];
    await sleep(900);
    const after = await page.evaluate(() => [scrollX, scrollY]);
    return { prevented: !!rec?.prevented, before, after };
  };
  const focusBox = () =>
    page.evaluate(() => {
      const box = [...document.querySelectorAll('input[type=checkbox]')].find((b) => b.offsetParent !== null && !b.closest('[data-boligbok]'));
      box?.focus();
      return document.activeElement?.type;
    });

  await search();
  check('card controls are on the cards', (await page.$$('[data-boligbok="card"]')).length > 10);
  await page.evaluate(() => {
    const w = document.createElement('div');
    w.id = 'wide-ad';
    w.style.cssText = 'width:2400px;height:10px';
    document.body.append(w);
  });
  await sleep(300);
  check('page scrolls sideways (wide ad stand-in)', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  let r = await press('ArrowRight');
  check('fresh page: Right steps the first home on screen, not the page', r.prevented && r.after[0] === 0 && !!(await kbd()), JSON.stringify(r));
  r = await press('ArrowLeft');
  check('Left too', r.prevented && r.after[0] === 0, JSON.stringify(r));
  await page.evaluate(() => document.getElementById('wide-ad')?.remove());
  await page.keyboard.press('Escape');
  await sleep(300);
  r = await press('ArrowDown');
  check('Down moves to a home', r.prevented && !!(await kbd()), JSON.stringify(r));

  // Focus left on a filter checkbox (as after clicking a filter).
  const focused = await focusBox();
  check('a filter checkbox has focus', focused === 'checkbox', focused);
  const from = await kbd();
  r = await press('ArrowDown');
  check('focus on a checkbox: Down moves to the next home, not the page', r.prevented && (await kbd()) !== from, JSON.stringify(r));
  await focusBox();
  r = await press('ArrowRight');
  check('focus on a checkbox: Right steps photos, not the page', r.prevented && r.after[0] === r.before[0], JSON.stringify(r));
  await focusBox();
  r = await press(' ');
  check('Space on a checkbox is left to it', !r.prevented, JSON.stringify(r));

  // Finn's search field keeps its arrows.
  await search();
  const typed = await page.evaluate(() => {
    const f = [...document.querySelectorAll('input[type=search], input[type=text]')].find((b) => b.offsetParent !== null);
    f?.focus();
    return !!f;
  });
  if (typed) {
    await page.keyboard.press('ArrowDown');
    await sleep(500);
    check('Down in a text field is left alone', !(await kbd()));
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
