// "One big photo instead of two?" in a real Firefox on the STORE build
// against live finn.no. WebDriver reaches into our closed shadow roots and
// clicks like a user; storage is read from the extension's book page in a
// second tab (needs MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1).
//
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4
//   MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 FIREFOX=/path/to/firefox node e2e/firefox-wide-cards.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(process.env.SELENIUM ? resolve(process.env.SELENIUM, 'x.js') : import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const out = resolve('e2e/out/firefox-wide-cards');
mkdirSync(out, { recursive: true });
const UUID = '0b011b0c-0000-4000-8000-000000000002';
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
const settings = async () => (await inBook(() => browser.storage.local.get('settings'))).settings ?? {};
const setSettings = (patch) => inBook(async (p) => { const s = (await browser.storage.local.get('settings')).settings ?? {}; await browser.storage.local.set({ settings: { ...s, ...p } }); }, patch);
const js = (fn, ...args) => driver.executeScript(`return (${fn})(...arguments)`, ...args);

async function load() {
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061');
  await sleep(4500);
  await js(() => {
    document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove());
    for (const el of [document.documentElement, document.body]) {
      el.classList.remove('sp-message-open');
      el.style.overflow = '';
      el.style.position = '';
    }
  });
  await sleep(1500);
}
/** Our question, inside the overlay's closed root, or null. */
async function ask() {
  try {
    const host = await driver.findElement(By.css('[data-boligbok="overlay"]'));
    const els = await (await host.getShadowRoot()).findElements(By.css('[data-bb-twin-ask]'));
    return els[0] ?? null;
  } catch {
    return null;
  }
}
async function waitAsk(ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const a = await ask();
    if (a || Date.now() > end) return a;
    await sleep(200);
  }
}
const boxes = (id) =>
  js((id) => {
    const a = document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement;
    return [...a.querySelectorAll(':scope > div:has(> img)')].map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), b: Math.round(r.bottom), shown: b.getClientRects().length > 0 }; });
  }, id);
const centre = async (id) => {
  await js((id) => document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`).parentElement.scrollIntoView({ block: 'center' }), id);
  await sleep(900);
};
const sideways = () => js(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

try {
  await driver.installAddon(ext, true);
  await sleep(2500);
  const handles = await driver.getAllWindowHandles();
  for (const h of handles.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(handles[0]);
  await setSettings({ guideDone: true, autoCheckAsked: true, locale: 'nb' });

  await load();
  const ids = await js(() => [...document.querySelectorAll('article:has(> [data-boligbok="card"])')].filter((a) => a.querySelectorAll(':scope > div:has(> img)').length > 1).map((a) => (a.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') || '').match(/finnkode=(\d+)/)?.[1]));
  if (!ids.length) throw new Error('no two-photo card on this search');
  const id = ids[0];
  await centre(id);
  const two = await boxes(id);
  check('two photos side by side to start with', two.length === 2 && two.every((b) => b.shown));
  const a = await waitAsk();
  check('the question shows on the first two-photo card', !!a);
  const text = a ? await a.getText() : '';
  check('it is Funn\'s, names both variants and says it can be changed in settings', /^Funn/.test(text.trim()) && text.includes('Original') && text.includes('Funns variant') && /innstillingene/.test(text), text.slice(0, 80));
  // WebDriver's rect is measured from the top of the document.
  const r = a ? await a.getRect() : null;
  const sy = await js(() => scrollY);
  check('it sits right under the card\'s photos', r && Math.abs(r.y - sy - two[0].b - 10) <= 2, `${r?.y - sy} vs ${two[0].b}`);
  check('nothing scrolls sideways', !(await sideways()));
  writeFileSync(`${out}/ask.png`, await driver.takeScreenshot(), 'base64');

  await (await a.findElement(By.css('[data-bb-twin="one"]'))).click();
  await sleep(900);
  check('picking Funn\'s variant stores it', (await settings()).twinPhotos === 'one');
  check('the question is gone', !(await ask()));
  const wide = await boxes(id);
  check('the card shows one photo, regular width', wide.filter((b) => b.shown).length === 1 && wide[0].w > 600, JSON.stringify(wide));
  check('nothing scrolls sideways', !(await sideways()));

  // Reload: still wide, no error, not asked again.
  await load();
  await centre(id);
  const w2 = await boxes(id);
  check('still one wide photo after a reload', w2.filter((b) => b.shown).length === 1 && w2[0].w > 600, JSON.stringify(w2));
  await sleep(1200);
  check('never asked again', !(await ask()));

  // Close keeps Finn's way.
  await setSettings({ twinPhotos: 'ask' });
  await load();
  await centre(id);
  const a2 = await waitAsk();
  check('asked again only because the test reset it', !!a2);
  if (a2) await (await a2.findElement(By.css('[data-bb-twin="close"]'))).click();
  await sleep(700);
  check('closing stores "two"', (await settings()).twinPhotos === 'two');
  check('closing keeps two photos', (await boxes(id)).filter((b) => b.shown).length === 2);
  check('the question is gone', !(await ask()));
} catch (e) {
  failed++;
  console.log('FAIL crashed:', e.stack);
} finally {
  await driver.quit();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
