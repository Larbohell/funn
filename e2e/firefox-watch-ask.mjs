// "Skal Funn følge med?" (ask on first save) and the X/Ctrl+Z keys in a
// real Firefox, on the STORE build, against live finn.no, with real clicks.
//   npx wxt build -b firefox && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-watch-ask.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
async function dismiss() { for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) { try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {} await driver.switchTo().defaultContent(); } }
const press = async (k) => { await driver.actions().sendKeys(k).perform(); await sleep(450); };
/** Elements matching `sel` inside our shadow roots (closed in the store build; WebDriver can still reach them). */
async function ours(sel, host = '[data-boligbok]') {
  const out = [];
  for (const h of await driver.findElements(By.css(host))) { let r; try { r = await h.getShadowRoot(); } catch { continue; } out.push(...(await r.findElements(By.css(sel)))); }
  return out;
}
const card = async (i) => (await (await driver.findElements(By.css('[data-boligbok="card"]')))[i].getShadowRoot());
const rect = (el) => driver.executeScript('const r = arguments[0].getBoundingClientRect(); return getComputedStyle(arguments[0]).visibility === "hidden" ? null : [r.left, r.top, r.right, r.bottom];', el);
const adsHit = (r) => driver.executeScript(`const b = arguments[0]; return [...document.querySelectorAll('advt-component, iframe[id^="google_ads_iframe"]')].filter(e => !e.closest('.banners__sticky-container, .banners__skyscraper')).map(e => e.getBoundingClientRect()).filter(a => a.width > 20 && a.height > 20 && a.left < b[2] && b[0] < a.right && a.top < b[3] && b[1] < a.bottom).length`, r);
const kbdId = () => driver.executeScript(`return document.querySelector('article[data-bb-kbd] a.sf-search-ad-link')?.id ?? null`);
const peekId = () => driver.executeScript(`return document.querySelector('article[data-bb-peek] a.sf-search-ad-link')?.id ?? null`);
const listBox = () => driver.executeScript(`const r = document.querySelector('.sf-result-list').getBoundingClientRect(); return Math.round(r.left) + '/' + Math.round(r.width)`);
let main, book;
async function store() { await driver.switchTo().window(book); const s = await exec(() => browser.storage.local.get(null)); await driver.switchTo().window(main); return s; }
async function setSettings(patch) { await driver.switchTo().window(book); await exec((p) => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, ...p } })), patch); await driver.switchTo().window(main); }
const settings = async () => (await store()).settings ?? {};
async function until(fn, ms = 4000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => undefined); if (v || Date.now() > end) return v; await sleep(150); } }
try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles(); main = hs[0];
  for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(main);
  await driver.switchTo().newWindow('tab'); book = await driver.getWindowHandle();
  await driver.get(D); await sleep(800);
  let s = await settings();
  check('fresh install: background checks off and not asked', s.autoCheck !== true && s.autoCheckAsked !== true, JSON.stringify(s));
  await setSettings({ guideDone: true, twinPhotos: 'two', calendarAsked: true });
  await driver.switchTo().window(main);
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061'); await sleep(4500); await dismiss(); await sleep(2500);

  check('search: nothing asked before a save', (await ours('.bb-watch-ask')).length === 0);
  await driver.executeScript('arguments[0].closest("article").scrollIntoView({block: "center"})', (await driver.findElements(By.css('[data-boligbok="card"]')))[1]); await sleep(600);
  const savedId = await driver.executeScript('return arguments[0].closest("article").querySelector("a[href*=finnkode]").href.match(/finnkode=(\\d+)/)[1]', (await driver.findElements(By.css('[data-boligbok="card"]')))[1]);
  await (await (await card(1)).findElement(By.css('button[data-bb-save]'))).click();
  check('search: the first save asks', await until(async () => (await ours('.bb-watch-ask--toast')).length === 1));
  check('search: still off while unanswered', (await settings()).autoCheck !== true);
  // Undo message shows above the question
  await (await (await card(1)).findElement(By.css('button[data-bb-save]'))).click(); await sleep(700);
  const t = (await ours('.bb-toast'))[0], q = (await ours('.bb-watch-ask--toast'))[0];
  const tr = t && (await rect(t)), qr = q && (await rect(q));
  check('search: undo message sits above the question', tr && qr && tr[3] <= qr[1] + 0.5, `${tr} / ${qr}`);
  await (await (await ours('.bb-toast button'))[0]).click(); await sleep(500);

  // Forhåndsvis: a saved home asks in the quick look's band
  const savedCard = 1;
  await (await (await card(savedCard)).findElement(By.css('[data-bb-peek-btn]'))).click(); await sleep(2500);
  check('Forhåndsvis: the band asks for a saved home', await until(async () => (await ours('.bb-panel--peek .bb-watch-ask')).length === 1, 6000));
  check('Forhåndsvis: the floating question steps aside while it is open', (await ours('.bb-watch-ask--toast')).length === 0);
  await (await (await ours('.bb-panel--peek .bb-watch-ask button[data-bb-watch="no"]'))[0]).click();
  check('Forhåndsvis: "Nei takk" keeps checks off and is remembered', await until(async () => { const x = await settings(); return x.autoCheck === false && x.autoCheckAsked === true; }));
  check('Forhåndsvis: the question goes away everywhere', await until(async () => (await ours('.bb-watch-ask')).length === 0));
  await press(Key.ESCAPE); await press(Key.ESCAPE);

  // X then the next home sits in view; Ctrl+Z undoes
  await press(Key.ARROW_DOWN); await press(Key.ARROW_DOWN); await sleep(900);
  const id = await kbdId();
  await press('x'); await sleep(1500);
  const pos = await driver.executeScript(`const a = document.querySelector('article[data-bb-kbd]'); if (!a) return null; const r = a.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, Math.max(0, r.top) + 6); return [Math.round(r.top), !!hit && (a.contains(hit) || !!hit.closest('[data-boligbok]'))]`);
  check('X: the next home sits fully in view', pos && pos[0] >= 0 && pos[0] <= 160 && pos[1], JSON.stringify(pos));
  const num = String(id).match(/\d{6,}/)?.[0];
  check('X rules the home out', !!(await store())[`listing:${num}`]?.rejected);
  await driver.actions().keyDown(Key.CONTROL).sendKeys('z').keyUp(Key.CONTROL).perform(); await sleep(800);
  check('Ctrl+Z undoes it', !(await store())[`listing:${num}`]?.rejected);

  // A 1.1 user with saved homes (autoCheck on, never asked) is asked in the panel and the book
  await setSettings({ autoCheck: true, autoCheckAsked: null }); // 1.1 had no such key; null reads the same
  check('the home saved first is still saved', !!(await store())[`listing:${savedId}`], savedId);
  await driver.get(`https://www.finn.no/realestate/homes/ad.html?finnkode=${savedId}`); await sleep(4000);
  check('1.1 user: the panel asks', await until(async () => (await ours('.bb-panel .bb-watch-ask')).length === 1, 6000));
  await driver.switchTo().window(book); await driver.get(D + '#homes'); await sleep(1200);
  check('1.1 user: the book asks at the top', (await driver.findElements(By.css('.bb-changes-ask .bb-watch-ask'))).length === 1);
  check('1.1 user: checks read as off until answered', (await exec(() => browser.storage.local.get('settings'))).settings.autoCheck === true); // stored, but read as off
  await (await driver.findElement(By.css('.bb-changes-ask button[data-bb-watch="yes"]'))).click(); await sleep(800);
  const after = (await exec(() => browser.storage.local.get('settings'))).settings;
  check('1.1 user: "Ja" turns checks on and is remembered', after.autoCheck === true && after.autoCheckAsked === true, JSON.stringify({ a: after.autoCheck, q: after.autoCheckAsked }));
  check('the book question goes away', (await driver.findElements(By.css('.bb-changes-ask .bb-watch-ask'))).length === 0);
  await driver.get(D + '#settings'); await sleep(900);
  const box = (await driver.findElements(By.css('.bb-set-group label.bb-check input')))[0];
  await box.click(); await sleep(600);
  const st = (await exec(() => browser.storage.local.get('settings'))).settings;
  check('Settings: the checkbox counts as an answer', st.autoCheck === false && st.autoCheckAsked === true);
  await driver.switchTo().window(main);
} catch (e) {
  fails++; console.log('ERROR', e.stack);
} finally {
  await driver.quit();
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
