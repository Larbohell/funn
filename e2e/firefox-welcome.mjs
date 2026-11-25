// The welcome onboarding and the quieter money marks in a real Firefox, on
// the STORE build, with real clicks (Firefox side of e2e/welcome.mjs):
// buy or rent saved as the setting, the Økonomi step that returns to the
// overview when finished, the ready state with one quiet Finn link, the pin
// tip only while unpinned, and on finn.no no "over what you can buy for"
// marks from example numbers, just one invite on the first card.
//   npx wxt build -b firefox && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-welcome.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000004', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1280, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const $ = (sel) => driver.findElements(By.css(sel));
const text = async (sel) => { const e = await $(sel); return e.length ? e[0].getText() : ''; };
const stage = async () => { const e = await $('.bb-welcome'); return e.length ? e[0].getAttribute('data-bb-stage') : null; };
async function until(fn, ms = 4000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => undefined); if (v || Date.now() > end) return v; await sleep(200); } }
async function click(sel) { const e = await $(sel); if (!e.length) throw new Error(`no ${sel}`); await e[0].click(); await sleep(400); }
async function clickText(sel, t) { for (const e of await $(sel)) if ((await e.getText()).includes(t)) { await e.click(); await sleep(400); return true; } throw new Error(`no ${sel} with ${t}`); }
const settings = () => exec(() => browser.storage.local.get('settings').then((r) => r.settings ?? {}));
const reset = (s) => exec((s) => browser.storage.local.clear().then(() => browser.storage.local.set({ settings: s })), s);
const base = { locale: 'nb', twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true };
async function dismiss() {
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {}
    await driver.switchTo().defaultContent();
  }
}

try {
  await driver.installAddon(ext, true); await sleep(2500);
  // Install opens the welcome page by itself.
  let hs = await driver.getAllWindowHandles();
  const urls = [];
  for (const h of hs) { await driver.switchTo().window(h); urls.push(await driver.getCurrentUrl()); }
  const wi = urls.findIndex((u) => u.startsWith(D) && u.endsWith('#welcome'));
  check('install opens the welcome page', wi >= 0, urls.join(' | '));
  for (const [i, h] of hs.entries()) if (i !== wi && i !== 0) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(hs[wi >= 0 ? wi : 0]);
  if (wi < 0) await driver.get(D + '#welcome');
  await reset(base);
  await driver.navigate().refresh(); await sleep(900);

  // 1. Buy or rent first, nothing pointing to Finn yet.
  check('first visit: welcome title', (await text('.bb-welcome h2')) === 'Velkommen til Funn', await text('.bb-welcome h2'));
  check('first visit: asks buy or rent', (await stage()) === 'aim' && (await $('.bb-welcome [data-bb-aim]')).length === 2);
  check('first visit: no link to finn.no', (await $('.bb-welcome a[href*="finn.no"]')).length === 0);
  const tipApi = await exec(() => typeof browser.action?.getUserSettings === 'function' ? browser.action.getUserSettings().then((u) => String(u?.isOnToolbar)) : 'none');
  const tips = (await $('.bb-pin-tip')).length;
  check('pin tip follows the toolbar', tipApi === 'true' ? tips === 0 : tips === 1, `isOnToolbar=${tipApi}, tips=${tips}`);
  await click('.bb-welcome [data-bb-aim="buy"]');
  check('buy saved as the setting', await until(async () => (await settings()).aim === 'buy'));

  // 2. Own numbers next; the walk-through, finished, comes back to the overview.
  check('buying: finances next, still no finn.no link', (await stage()) === 'money' && (await $('.bb-welcome a[href*="finn.no"]')).length === 0, await stage());
  await click('.bb-welcome-back');
  check('back asks again', await until(async () => (await settings()).aim === 'ask' && (await stage()) === 'aim'));
  await click('.bb-welcome [data-bb-aim="buy"]');
  await click('[data-bb-welcome="setup"]');
  check('setup opens the walk-through', (await driver.getCurrentUrl()).endsWith('#money=start') && (await $('.bb-guide')).length === 1);
  check('the walk-through does not ask buy or rent again', (await $('.bb-guide [data-bb-aim]')).length === 0);
  await clickText('.bb-guide-tile', 'Bare meg');
  const eq = await $('.bb-guide-step input');
  await eq[0].sendKeys('500000');
  await click('.bb-guide-nav button[type=submit]');
  for (let i = 0; i < 4 && !(await text('.bb-guide-nav button[type=submit]')).includes('Ferdig'); i++) await click('.bb-guide-nav button[type=submit]');
  const rate = await $('.bb-guide-step input');
  if (rate.length) await rate[0].sendKeys('4,9');
  await click('.bb-guide-nav button[type=submit]');
  check('finished: back on the overview, ready', await until(async () => (await driver.getCurrentUrl()).endsWith('#homes') && (await stage()) === 'ready', 5000), await driver.getCurrentUrl());
  const s = await settings();
  check('finished: equity saved', s.equity === 500000 && s.guideDone === true, JSON.stringify({ equity: s.equity, guideDone: s.guideDone }));
  check('ready: "Da er du klar", two sketches', (await text('.bb-welcome h2')) === 'Da er du klar' && (await $('.bb-welcome-fig')).length === 2);
  check('ready: one quiet link to homes for sale, no button', (await $('.bb-welcome a[href*="finn.no/realestate/homes"]')).length === 1 && (await $('.bb-welcome a.bb-btn')).length === 0);
  // 500 000 is also the example amount: typed, it still counts as the user's own number.
  check('ready with equity: no example-numbers line', !(await text('.bb-welcome')).includes('eksempeltall'));
  check('the finn.no link opens in a new tab', (await (await $('.bb-welcome-finn a'))[0].getAttribute('target')) === '_blank');

  // 3. Renting, later visit: finances next, "Senere" moves on.
  await reset(base);
  await driver.get('about:blank'); // a fresh load, not a hash change on the welcome tab
  await driver.get(D + '#homes'); await sleep(900);
  check('later visit: plain empty title', (await text('.bb-welcome h2')) === 'Ingen funn ennå', await text('.bb-welcome h2'));
  await click('.bb-welcome [data-bb-aim="rent"]');
  check('renting: finances next', (await stage()) === 'money' && (await text('.bb-welcome h3')).includes('økonomien'));
  await click('[data-bb-welcome="later"]');
  check('later: ready, link to rentals', (await stage()) === 'ready' && (await $('.bb-welcome a[href*="finn.no/realestate/lettings"]')).length === 1);

  // 4. finn.no with nothing in Økonomi: no limit marks, one invite on one card.
  await reset({ ...base, aim: 'buy', guideDone: true });
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061'); await sleep(4000); await dismiss(); await sleep(1500);
  const inShadows = async (sel) => {
    let n = 0, first;
    for (const h of await $('[data-boligbok="card"]')) for (const e of await (await h.getShadowRoot()).findElements(By.css(sel))) { n++; first ??= e; }
    return { n, first };
  };
  check('nothing set up: no "over what you can buy for" marks', (await inShadows('.bb-card-limit')).n === 0);
  const inv = await inShadows('.bb-card-invite');
  check('nothing set up: one invite, on one card', inv.n === 1, String(inv.n));
  check('the invite is quiet text, not red pen', inv.first ? (await inv.first.getCssValue('color')) === (await (await inv.first.findElement(By.css('svg'))).getCssValue('color')) : false);
  if (inv.first) {
    const finnTab = await driver.getWindowHandle();
    await driver.executeScript('arguments[0].scrollIntoView({block:"center"})', inv.first); await sleep(500);
    await inv.first.click(); await sleep(1500);
    hs = await driver.getAllWindowHandles();
    let opened = '';
    for (const h of hs) { await driver.switchTo().window(h); const u = await driver.getCurrentUrl(); if (u.startsWith(D)) opened = u; }
    check('the invite opens the walk-through', opened.endsWith('#money=start'), opened);
    await driver.switchTo().window(finnTab);
  }
  await exec(() => browser.runtime.id).catch(() => {});
  await driver.get(D); await sleep(400);
  await exec(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, equity: 400000 }, offers: { amount: 2000000, offers: [] } })));
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061'); await sleep(4000); await dismiss(); await sleep(1500);
  check('set up: no invite', (await inShadows('.bb-card-invite')).n === 0);
  check('set up: limit marks are back above what you can buy for', (await inShadows('.bb-card-limit')).n > 0);
} catch (e) {
  check('run', false, String(e).slice(0, 300));
} finally {
  await driver.quit();
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
