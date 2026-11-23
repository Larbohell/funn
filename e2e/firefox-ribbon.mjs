// The Funn ribbon into the overview on search pages, in a real Firefox on the
// STORE build against live finn.no. WebDriver reaches into our closed shadow roots and
// clicks like a user; storage is read from the extension's book page in a
// second tab (needs MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1).
//
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4
//   MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 FIREFOX=/path/to/firefox node e2e/firefox-ribbon.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(process.env.SELENIUM ? resolve(process.env.SELENIUM, 'x.js') : import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const out = resolve('e2e/out/firefox-ribbon');
mkdirSync(out, { recursive: true });
const UUID = '0b011b0c-0000-4000-8000-000000000007';
const D = `moz-extension://${UUID}/dashboard.html`;

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${String(detail).slice(0, 300)})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
if (process.env.FIREFOX) opts.setBinary(process.env.FIREFOX);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();

let bookTab;
async function inBook(fn, ...args) {
  const back = await driver.getWindowHandle();
  if (!bookTab) {
    await driver.switchTo().newWindow('tab');
    bookTab = await driver.getWindowHandle();
    await driver.get(D);
    await sleep(800);
  } else await driver.switchTo().window(bookTab);
  try {
    return await driver.executeAsyncScript(
      `const done = arguments[arguments.length - 1];
       Promise.resolve((${fn})(...Array.from(arguments).slice(0, -1))).then(done, (e) => done({ error: String(e) }));`,
      ...args,
    );
  } finally {
    await driver.switchTo().window(back);
  }
}
const setSettings = (patch) => inBook(async (p) => { const s = (await browser.storage.local.get('settings')).settings ?? {}; await browser.storage.local.set({ settings: { ...s, ...p } }); }, patch);
const js = (fn, ...args) => driver.executeScript(`return (${fn})(...arguments)`, ...args);


async function load(url = 'https://www.finn.no/realestate/homes/search.html') {
  await driver.get(url);
  await sleep(4500);
  await js(() => {
    document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove());
    for (const el of [document.documentElement, document.body]) {
      el.classList.remove('sp-message-open');
      el.style.overflow = '';
      el.style.position = '';
    }
  });
  await sleep(1800);
}
async function inRoot(hostSel, sel) {
  try {
    const host = await driver.findElement(By.css(hostSel));
    return (await (await host.getShadowRoot()).findElements(By.css(sel)))[0] ?? null;
  } catch {
    return null;
  }
}
const ribbon = () => inRoot('[data-boligbok="overlay"]', 'button.bb-ribbon--book');
const waitRibbon = async (ms = 6000) => { const end = Date.now() + ms; for (;;) { const r = await ribbon(); if (r || Date.now() > end) return r; await sleep(250); } };
const label = async () => ((await (await ribbon())?.getText()) ?? '').replace(/\s+/g, ' ').trim();
const resultsRight = () => js(() => { let g = document.querySelector('.sf-result-list')?.parentElement; while (g && getComputedStyle(g).display !== 'grid') g = g.parentElement; return g?.getBoundingClientRect().right ?? null; });
const sideways = () => js(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const savedCount = async () => Object.entries(await inBook(() => browser.storage.local.get(null))).filter(([k, l]) => k.startsWith('listing:') && !l.rejected).length;

try {
  await driver.installAddon(ext, true);
  await sleep(2500);
  const handles = await driver.getAllWindowHandles();
  for (const h of handles.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(handles[0]);
  await setSettings({ guideDone: true, autoCheckAsked: true, calendarAsked: true, twinPhotos: 'two', locale: 'nb' });
  // Three saved homes and one ruled out.
  await inBook(async () => {
    const now = Date.now();
    const l = (id, extra = {}) => ({ id, kind: 'buy', url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, facts: { title: 'Test ' + id, status: 'active' }, note: '', tags: [], overrides: {}, addedAt: now, updatedAt: now, changes: [], ...extra });
    await browser.storage.local.set({ 'listing:400000001': l('400000001'), 'listing:400000002': l('400000002'), 'listing:400000003': l('400000003'), 'listing:400000004': l('400000004', { rejected: { at: now } }) });
  });
  await sleep(1500);

  await load();
  const r = await waitRibbon();
  check('the ribbon hangs on the search page', !!r);
  check('it says Funn and the number of saved homes', (await label()) === 'Funn 3', await label());
  const rect = await r.getRect();
  const sy = await js(() => scrollY);
  const right = await resultsRight();
  check('it hangs from the top of the window, under Finn\'s bar', Math.abs(rect.y - sy - 50) <= 2, rect.y - sy);
  check('it stays clear of the results', rect.x >= right + 12, `${rect.x} vs ${right}`);
  check('no native title tooltip', (await r.getDomAttribute('title')) === null);
  check('nothing scrolls sideways', !(await sideways()));

  await driver.actions().move({ origin: r }).perform();
  await sleep(1000);
  const tip = await inRoot('[data-boligbok="tips"]', '.bb-tip.is-on');
  const tipText = tip ? await tip.getText() : '';
  check('hover shows our note', tipText.includes('Åpne oversikten') && tipText.includes('Tre boliger du har lagret'), tipText.replace(/\n/g, ' | '));
  writeFileSync(`${out}/hover.png`, await driver.takeScreenshot(), 'base64');
  await driver.actions().move({ x: 600, y: 600 }).perform();

  await js(() => scrollBy(0, 1800));
  await sleep(900);
  const r2 = await (await ribbon()).getRect();
  const sy2 = await js(() => scrollY);
  check('it stays put while the page scrolls', Math.abs(r2.y - sy2 - (rect.y - sy)) <= 2 && Math.abs(r2.x - rect.x) < 1, `${r2.y - sy2}`);

  // Saving a home from a card counts it.
  const barRoot = await (await driver.findElement(By.css('[data-boligbok="card"]'))).getShadowRoot();
  const save = await barRoot.findElement(By.css('button[aria-label="Lagre"]'));
  await driver.executeScript('arguments[0].scrollIntoView({block:"center"})', save);
  await sleep(400);
  await save.click();
  await sleep(1800);
  check('saving a home counts it on the ribbon', (await label()) === 'Funn 4' && (await savedCount()) === 4, await label());

  // A click opens the overview.
  const before = await driver.getAllWindowHandles();
  await (await ribbon()).click();
  await sleep(2000);
  const now = await driver.getAllWindowHandles();
  const fresh = now.filter((h) => !before.includes(h));
  let url = '';
  const here = await driver.getWindowHandle();
  if (fresh[0]) { await driver.switchTo().window(fresh[0]); url = await driver.getCurrentUrl(); await driver.close(); await driver.switchTo().window(here); }
  else {
    // The overview tab from the storage helper may have been reused.
    await driver.switchTo().window(bookTab); url = await driver.getCurrentUrl(); await driver.switchTo().window(here);
  }
  check('a click opens the overview', url.startsWith(D), url || `${now.length} tabs`);

  await load('https://www.finn.no/realestate/lettings/search.html');
  check('the ribbon hangs on the rental search too', !!(await waitRibbon()));

  await driver.manage().window().setRect({ width: 1000, height: 850 });
  await sleep(900);
  const narrow = await ribbon();
  check('1000px: no room, so no ribbon', !narrow || !(await narrow.isDisplayed()));
  check('1000px: nothing scrolls sideways', !(await sideways()));
} catch (e) {
  failed++;
  console.log('FAIL crashed:', e.stack);
} finally {
  await driver.quit();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
