// The "?" notes in a real Firefox, on the STORE build, with real clicks and
// keys: Finances and the loan-offer headers open a floating note that moves
// nothing, stays in view, and closes on Escape, a click elsewhere and a second
// press. Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-help-notes.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000007', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`);
};
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1280, height: 800 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US');
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) =>
  driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const $ = (css) => driver.findElements(By.css(css));
const popOn = async () => (await $('.bb-tip--pop.is-on')).length;
const layout = () =>
  driver.executeScript(() =>
    [...document.querySelectorAll('main *')].filter((e) => !e.classList.contains('bb-sr')).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`; }).join('|'),
  );
const rect = (el) => driver.executeScript((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight }; }, el);
try {
  await driver.installAddon(ext, true);
  await sleep(2500);
  const hs = await driver.getAllWindowHandles();
  for (const h of hs.slice(1)) {
    await driver.switchTo().window(h);
    await driver.close();
  }
  await driver.switchTo().window(hs[0]);
  await driver.get(D);
  await sleep(600);
  await exec(() =>
    browser.storage.local.clear().then(() =>
      browser.storage.local.set({
        settings: { aim: 'buy', guideDone: true, equity: 500000, incomeMonthly: 50000 },
        offers: { amount: 0, offers: [{ bank: 'Testbank', feeMonthly: 50, id: 'o1', ratePct: 5, setupFee: 0, years: 30 }], selected: 'o1' },
      }),
    ),
  );
  await driver.get(D + '#money');
  await driver.navigate().refresh();
  await sleep(1200);

  const helps = await $('main .bb-whatis');
  check('finances: has "?" buttons', helps.length >= 3, helps.length);
  const before = await layout();
  await helps[0].click();
  await sleep(250);
  check('a click opens a floating note', (await popOn()) === 1);
  const pop = (await $('.bb-tip--pop.is-on'))[0];
  check('it explains the word', pop && /BSU/.test(await pop.getText()), pop && (await pop.getText()));
  check('nothing on the page moved', (await layout()) === before);
  const r = pop && (await rect(pop));
  check('the note is inside the viewport', r && r.x >= 0 && r.y >= 0 && r.x + r.w <= r.vw && r.y + r.h <= r.vh, JSON.stringify(r));
  await driver.actions().sendKeys(Key.ESCAPE).perform();
  await sleep(150);
  check('Escape closes it', (await popOn()) === 0);
  check('focus is back on the button', await driver.executeScript((e) => document.activeElement === e, helps[0]));
  await driver.actions().sendKeys(Key.ENTER).perform();
  await sleep(150);
  check('Enter opens it', (await popOn()) === 1);
  await helps[0].click();
  await sleep(150);
  check('a second press closes it', (await popOn()) === 0);
  await helps[0].click();
  await sleep(150);
  await (await $('.bb-tip--pop.is-on'))[0].click();
  await sleep(100);
  check('a click on the note keeps it open', (await popOn()) === 1);
  await driver.actions().move({ x: 1250, y: 690 }).click().perform();
  await sleep(150);
  check('a click elsewhere closes it', (await popOn()) === 0);

  const heads = await $('.bb-offer-table th .bb-whatis');
  check('offers: seven header notes', heads.length === 7, heads.length);
  await driver.executeScript((e) => e.scrollIntoView({ block: 'center' }), heads[6]);
  await sleep(200);
  const tb = await layout();
  await heads[6].click();
  await sleep(200);
  const p2 = (await $('.bb-tip--pop.is-on'))[0];
  const r2 = p2 && (await rect(p2));
  check('offers: last column note inside the viewport', r2 && r2.x >= 0 && r2.x + r2.w <= r2.vw && r2.y + r2.h <= r2.vh, JSON.stringify(r2));
  check('offers: the table did not move', (await layout()) === tb);

  // The panel on finn.no: the ledger's "?" notes, in closed shadow roots, dark theme.
  await exec(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, locale: 'nb', theme: 'dark', aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true, ledgerOpen: true } })));
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061');
  await sleep(4000);
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {}
    await driver.switchTo().defaultContent();
  }
  const fid = await driver.executeScript(() => document.querySelector('article a[href*="finnkode="]')?.getAttribute('href').match(/finnkode=(\d+)/)?.[1]);
  await driver.get(`https://www.finn.no/realestate/homes/ad.html?finnkode=${fid}`);
  await sleep(5000);
  const root = await (await $('[data-boligbok="panel"]'))[0].getShadowRoot();
  const tipsRoot = async () => { const h = await $('[data-boligbok="tips"]'); return h.length ? h[0].getShadowRoot() : undefined; };
  const panelPop = async () => { const r = await tipsRoot(); return r ? (await r.findElements(By.css('.bb-tip--pop.is-on')))[0] : undefined; };
  const qs = await root.findElements(By.css('.bb-ledger .bb-whatis'));
  check('panel: the ledger has "?" buttons', qs.length > 3, qs.length);
  const ledger = (await root.findElements(By.css('.bb-ledger')))[0];
  await driver.executeScript((e) => e.scrollIntoView({ block: 'center' }), qs[0]);
  await sleep(300);
  const ledgerBefore = JSON.stringify(await rect(ledger));
  await qs[0].click();
  await sleep(250);
  let pp = await panelPop();
  const pr = pp && (await rect(pp));
  check('panel: a click opens a floating note', !!pp);
  check('panel: the note is inside the viewport (panel at the right edge)', pr && pr.x >= 0 && pr.x + pr.w <= pr.vw && pr.y >= 0 && pr.y + pr.h <= pr.vh, JSON.stringify(pr));
  check('panel: the ledger did not grow or move', JSON.stringify(await rect(ledger)) === ledgerBefore);
  check('panel: dark paper in dark theme', pp && /rgb\((\d{1,2}), (\d{1,2}), (\d{1,2})\)/.test(await pp.getCssValue('background-color')), pp && (await pp.getCssValue('background-color')));
  check('panel: screen-reader copy present', ((await (await root.findElements(By.css('.bb-ledger [role="status"]'))).map((e) => e.getAttribute('textContent')).reduce(async (a, b) => (await a) + (await b), '')) || '').length > 20);
  await driver.actions().move({ origin: pp, x: 0, y: 0 }).click().perform();
  await sleep(200);
  check('panel: a click on the note keeps it open', !!(await panelPop()));
  await driver.actions().sendKeys(Key.ESCAPE).perform();
  await sleep(250);
  check('panel: Escape closes only the note', !(await panelPop()) && (await root.findElements(By.css('.bb-panel'))).length === 1);
  await driver.actions().sendKeys(Key.SPACE).perform();
  await sleep(250);
  check('panel: focus is back on the button (Space reopens the same note)', !!(await panelPop()) && (await qs[0].getAttribute('aria-expanded')) === 'true');
  await driver.actions().sendKeys(Key.ESCAPE).perform();
  await sleep(250);
  await qs[3].sendKeys(Key.SPACE);
  await sleep(250);
  check('panel: Space opens a note', !!(await panelPop()) && (await qs[3].getAttribute('aria-expanded')) === 'true');
  // Another "?" pressed while it is open (a script click: the open note may cover nearby buttons).
  await driver.executeScript((e) => e.click(), qs[1]);
  await sleep(250);
  const opened = (await Promise.all(qs.map((q) => q.getAttribute('aria-expanded')))).filter((x) => x === 'true').length;
  check('panel: only one note open at a time', opened === 1 && (await qs[1].getAttribute('aria-expanded')) === 'true' && !!(await panelPop()), String(opened));
  await qs[1].click();
  await sleep(250);
  check('panel: a second press closes it', !(await panelPop()));
  await qs[3].sendKeys(Key.ENTER);
  await sleep(200);
  await qs[3].sendKeys(Key.TAB);
  await sleep(250);
  check('panel: Tab away closes it', !(await panelPop()));
} catch (e) {
  fails++;
  console.log('FAIL  crashed:', e.message);
} finally {
  await driver.quit();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
