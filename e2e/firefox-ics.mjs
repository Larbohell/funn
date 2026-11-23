// Firefox STORE build: the first press on a calendar button asks which
// calendar (once); picking the calendar file saves an .ics file (the helper
// link lives in our closed shadow root, never in Finn's page). The next press
// saves straight away.
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 && node e2e/firefox-ics.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(process.env.SELENIUM ? resolve(process.env.SELENIUM, 'x.js') : import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const dir = resolve(process.env.DL ?? 'e2e/out/firefox-dl');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.originControls.grantByDefault', true)
  .setPreference('browser.download.folderList', 2)
  .setPreference('browser.download.dir', dir)
  .setPreference('browser.download.useDownloadDir', true)
  .setPreference('browser.download.always_ask_before_handling_new_types', false)
  .setPreference('browser.helperApps.neverAsk.saveToDisk', 'text/calendar');
if (process.env.FIREFOX) opts.setBinary(process.env.FIREFOX);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
try {
  await driver.installAddon(ext, true);
  await sleep(1500);
  const handles = await driver.getAllWindowHandles();
  for (const h of handles.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(handles[0]);
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061');
  await sleep(4000);
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) await b[0].click(); } catch {}
    await driver.switchTo().defaultContent();
  }
  await sleep(2000);
  const hosts = await driver.findElements(By.css('[data-boligbok="card"]'));
  check('card bars injected', hosts.length > 5, `${hosts.length}`);
  let clicked = null;
  for (const h of hosts) {
    const btns = await (await h.getShadowRoot()).findElements(By.css('[data-bb-cal="ics"]'));
    if (!btns.length) continue;
    await driver.executeScript('arguments[0].scrollIntoView({block:"center"})', h);
    await sleep(800);
    await btns[0].click();
    clicked = h;
    break;
  }
  check('found a card with one viewing', !!clicked);
  await sleep(600);
  const overlay = await (await driver.findElement(By.css('[data-boligbok="overlay"]'))).getShadowRoot();
  const ask = await overlay.findElements(By.css('[data-bb-cal-ask]'));
  check('the first press asks which calendar, Funn-branded', ask.length === 1 && /^Funn/.test((await ask[0].getText()).trim()), ask.length ? (await ask[0].getText()).slice(0, 60) : '');
  check('nothing is saved before an answer', !readdirSync(dir).some((f) => f.endsWith('.ics')));
  if (ask.length) await (await ask[0].findElement(By.css('[data-bb-cal-pick="ics"]'))).click();
  let files = [];
  for (let i = 0; i < 40 && !files.some((f) => f.endsWith('.ics')); i++) { await sleep(250); files = readdirSync(dir); }
  const ics = files.find((f) => f.endsWith('.ics'));
  check('the .ics file is saved', !!ics, files.join(', '));
  if (ics) check('it is a calendar file', readFileSync(`${dir}/${ics}`, 'utf8').includes('BEGIN:VEVENT'));
  check('the question is gone', (await overlay.findElements(By.css('[data-bb-cal-ask]'))).length === 0);
  if (clicked) {
    const before = readdirSync(dir).filter((f) => f.endsWith('.ics')).length;
    await (await (await clicked.getShadowRoot()).findElement(By.css('[data-bb-cal="ics"]'))).click();
    await sleep(600);
    check('the next press asks nothing', (await overlay.findElements(By.css('[data-bb-cal-ask]'))).length === 0);
    let n = before;
    for (let i = 0; i < 40 && n === before; i++) { await sleep(250); n = readdirSync(dir).filter((f) => f.endsWith('.ics')).length; }
    check('…and saves straight away', n > before, `${before} -> ${n}`);
  }
  const leaked = await driver.executeScript('return document.querySelectorAll("a[href^=blob]").length');
  check("no helper link left in Finn's page", leaked === 0);
} finally {
  await driver.quit();
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
