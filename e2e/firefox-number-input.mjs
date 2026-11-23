// Amount fields in Firefox (store build): grouping while typing, caret,
// Backspace/Delete over spaces, letters ignored, real Ctrl+V paste cleanup,
// stored as a plain number. Chrome's fuller version is e2e/number-input.mjs.
//   npx wxt zip -b firefox; unzip to a dir; EXT=<dir> MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-number-input.mjs
// Selenium's Key.chord(CONTROL, 'v') types a plain v in headless Firefox; hold the key with keyDown/keyUp.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001';
const D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (n, ok, d = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}  ${d}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }));
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const field = () => driver.executeScript(`const el=document.activeElement; return el.value.slice(0,el.selectionStart)+'|'+el.value.slice(el.selectionEnd)`);
const press = async (...k) => { for (const x of k) { await driver.actions().sendKeys(x).perform(); await sleep(60); } };
try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles(); for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); } await driver.switchTo().window(hs[0]);
  await driver.get(D); await sleep(800);
  await exec(() => browser.storage.local.set({ settings: { guideDone: true, twinPhotos: 'two', calendarAsked: true } }));
  await driver.get(D + '#money'); await sleep(1200);
  await driver.findElement(By.css('.bb-set-list button.bb-editable[data-bb-label="Egenkapital"]')).click(); await sleep(300);
  await press(Key.chord(Key.CONTROL, 'a'), Key.BACK_SPACE);
  const seen = []; for (const d of '2150000') { await press(d); seen.push(await field()); }
  check('groups while typing', seen.join(' / ') === '2| / 21| / 215| / 2 150| / 21 500| / 215 000| / 2 150 000|', seen.join(' / '));
  await press(Key.HOME, Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.ARROW_RIGHT, '9');
  check('typing in the middle', (await field()) === '21 9|50 000', await field());
  await press(Key.HOME, Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.BACK_SPACE);
  check('Backspace after a space', (await field()) === '2| 950 000', await field());
  await press(Key.BACK_SPACE, '1', Key.DELETE);
  check('Delete before a space', (await field()) === '1|50 000', await field());
  await press(Key.END, 'x');
  check('letters ignored', (await field()) === '150 000|', await field());
  await press(Key.ENTER); await sleep(400);
  await driver.executeScript(`const ta=document.createElement('textarea'); ta.value='kr 3.400.000'; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();`);
  await driver.findElement(By.css('.bb-set-list button.bb-editable[data-bb-label="Egenkapital"]')).click(); await sleep(300);
  await driver.actions().keyDown(Key.CONTROL).sendKeys('a').sendKeys('v').keyUp(Key.CONTROL).perform();
  await sleep(200);
  check('paste is cleaned up', /^3 400 000\|?$/.test((await field()).replace('|', '')) , await field());
  await press(Key.ENTER); await sleep(500);
  const st = await exec(() => browser.storage.local.get('settings'));
  check('stored as a plain number', st.settings?.equity === 3400000, JSON.stringify(st.settings?.equity));
} finally { await driver.quit(); }
process.exitCode = failed ? 1 : 0;
console.log(failed ? `${failed} FAILED` : 'all passed');
