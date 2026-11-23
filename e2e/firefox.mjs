// Runs the Firefox STORE build (closed shadow roots, no test hooks) in a real
// Firefox (via geckodriver) against live finn.no and checks the main flows.
// Used by .github/workflows/firefox.yml, since Firefox can't be downloaded in
// every sandbox. WebDriver reaches into closed shadow roots, and storage is
// read from the extension's own book page, which needs
// MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1. Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, until } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const out = resolve('e2e/out/firefox');
mkdirSync(out, { recursive: true });
const UUID = '0b011b0c-0000-4000-8000-000000000001';
const BASE = `moz-extension://${UUID}`;
const D = `${BASE}/dashboard.html`;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const caps = await driver.getCapabilities();
console.log('Firefox', caps.get('browserVersion'));

async function shot(name) {
  try {
    writeFileSync(`${out}/${name}.png`, await driver.takeScreenshot(), 'base64');
  } catch {
    // Extension pages are privileged; WebDriver can only capture them as part
    // of the whole browser window, from the chrome context.
    try {
      await driver.setContext(firefox.Context.CHROME);
      writeFileSync(`${out}/${name}.png`, await driver.takeScreenshot(), 'base64');
    } catch (e) { console.log('shot failed', name, String(e).slice(0, 120)); }
    finally { await driver.setContext(firefox.Context.CONTENT); }
  }
}
async function go(url, wait = 4000) {
  await driver.get(url);
  await sleep(wait);
  await dismissCookies();
}
async function dismissCookies() {
  // Finn's consent dialog lives in an iframe.
  const frames = await driver.findElements(By.css('iframe[id^="sp_message_iframe"], iframe[title*="samtykke" i], iframe[title*="consent" i]'));
  for (const f of frames) {
    try {
      await driver.switchTo().frame(f);
      const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle") or contains(., "Aksepter") or contains(@title, "Godta")]'));
      if (b.length) { await b[0].click(); await sleep(600); }
    } catch {}
    await driver.switchTo().defaultContent();
  }
}
/**
 * Runs a script in the extension's book page (a second tab kept open for
 * this), where `browser.*` is available, then comes back to the Finn tab.
 */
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
const storage = () => inBook(() => browser.storage.local.get(null));
async function shadow(sel, index = 0) {
  await driver.wait(until.elementLocated(By.css(sel)), 8000);
  const hosts = await driver.findElements(By.css(sel));
  return hosts[index].getShadowRoot();
}
/** Visible text of our UI inside a (closed) shadow root, or null. */
async function shadowText(sel) {
  try {
    const root = await shadow(sel);
    return await (await root.findElement(By.css('.bb-root'))).getText();
  } catch {
    return null;
  }
}

try {
  await driver.installAddon(ext, true);
  await sleep(2500);

  // First run: the welcome page opens by itself.
  const handles = await driver.getAllWindowHandles();
  const urls = [];
  for (const h of handles) { await driver.switchTo().window(h); urls.push(await driver.getCurrentUrl()); }
  check('welcome page opens on install', urls.some((u) => u.startsWith(D) && u.includes('welcome')), urls.join(' | '));
  const welcome = handles[urls.findIndex((u) => u.includes('welcome'))];
  if (welcome) { await driver.switchTo().window(welcome); await sleep(500); await shot('01-welcome'); }
  for (const h of handles) if (h !== handles[0]) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(handles[0]);


  // Buy listing: sidebar, tag, note.
  const BUY = process.env.LISTING ?? 'https://www.finn.no/realestate/homes/ad.html?finnkode=481331672';
  await go(BUY, 6000);
  const panelText = await shadowText('[data-boligbok="panel"]');
  check('site access to finn.no (content script runs)', panelText !== null);
  check('listing panel renders (buy)', panelText && panelText.length > 50, (panelText ?? '').slice(0, 160));
  check('panel shows a monthly cost', /kr|mnd/i.test(panelText ?? ''));
  let layout = null;
  try {
    const p = await (await shadow('[data-boligbok="panel"]')).findElement(By.css('.bb-panel'));
    const r = await p.getRect();
    layout = { x: Math.round(r.x), w: Math.round(r.width), pos: await p.getCssValue('position'), bg: await p.getCssValue('background-color'), vw: await driver.executeScript('return innerWidth') };
  } catch (e) { layout = { error: String(e).slice(0, 120) }; }
  check('panel docks on the right with its styles applied', layout && layout.pos === 'fixed' && layout.x + layout.w >= layout.vw - 20 && layout.w >= 300 && layout.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(layout));
  await shot('02-listing');
  const id = BUY.match(/finnkode=(\d+)/)[1];
  try {
    const P = await shadow('[data-boligbok="panel"]');
    const marks = await P.findElements(By.css('button.bb-mark'));
    check('panel has tag buttons', marks.length >= 2, `${marks.length}`);
    await marks[0].click();
    await sleep(400);
    const ta = await P.findElement(By.css('textarea'));
    await ta.click();
    await ta.sendKeys('Sjekk fukt i kjelleren');
    await sleep(1200);
    await shot('03-listing-tagged');
  } catch (e) { check('panel interaction', false, String(e).slice(0, 200)); }
  let st = await storage();
  const saved = st['listing:' + id];
  check('tag saved', saved?.tags?.length > 0, JSON.stringify(saved?.tags));
  check('note saved', saved?.note?.includes('fukt'), JSON.stringify(saved?.note));
  check('facts parsed (price)', saved?.facts?.askingPrice > 0, JSON.stringify({ price: saved?.facts?.askingPrice, addr: saved?.facts?.address }));

  // Buy search: card bars, tag via popover, strike.
  // The one-time two-photo and calendar questions are tested elsewhere; answer them here.
  await inBook(() => browser.storage.local.get('settings').then((r) => browser.storage.local.set({ settings: { ...(r.settings ?? {}), twinPhotos: 'two', calendarAsked: true } })));
  await go('https://www.finn.no/realestate/homes/search.html?location=0.20061', 5000);
  await sleep(1500);
  const bars = await driver.findElements(By.css('[data-boligbok="card"]'));
  check('search card bars render', bars.length >= 5, `${bars.length}`);
  let barBox = {};
  try {
    const hr = await bars[1].getRect();
    const btns = await (await bars[1].getShadowRoot()).findElements(By.css('button'));
    const card = await driver.executeScript('return Math.round(arguments[0].closest("article").getBoundingClientRect().width)', bars[1]);
    barBox = { w: Math.round(hr.width), h: Math.round(hr.height), buttons: btns.length, btnSize: btns[0] ? Math.round((await btns[0].getRect()).width) : 0, card };
  } catch (e) { barBox = { error: String(e).slice(0, 120) }; }
  check('card bar spans the card with sized buttons', barBox.h >= 30 && barBox.h <= 80 && barBox.buttons >= 3 && barBox.btnSize >= 24 && barBox.w >= barBox.card - 40, JSON.stringify(barBox));
  try {
    await driver.executeScript('arguments[0].scrollIntoView({block:"center"})', bars[1]);
    await sleep(500);
    const b1 = await bars[1].getShadowRoot();
    await (await b1.findElement(By.css('button[aria-label="Merkelapper"]'))).click();
    await sleep(500);
    await shot('04-search-tagpop');
    const ov = await shadow('[data-boligbok="overlay"]');
    await (await ov.findElement(By.css('button.bb-mark'))).click();
    await sleep(400);
    await driver.actions().sendKeys('').perform();
    await sleep(300);
    const b2 = await bars[2].getShadowRoot();
    await driver.executeScript('arguments[0].scrollIntoView({block:"center"})', bars[2]);
    await sleep(300);
    await (await b2.findElement(By.css('button[aria-label="Velg bort"]'))).click();
    await sleep(800);
    const struck = await driver.executeScript('return document.querySelectorAll("article[data-bb-struck]").length');
    const fold = await driver.executeScript('const a = document.querySelector("article[data-bb-struck]"); return a && Math.round(a.getBoundingClientRect().height)');
    check('strike folds the card', struck >= 1 && fold > 0 && fold < 120, `${struck} struck, folded to ${fold}px`);
    await shot('05-search-struck');
    // The struck line still opens the listing.
    const struckHost = await driver.findElement(By.css('article[data-bb-struck] > [data-boligbok="card"]'));
    const struckHref = await driver.executeScript('const a = arguments[0].closest("article").querySelector("a[href*=finnkode]"); return a && a.href', struckHost);
    // Folding can let the browser's scroll anchoring slide the line up under
    // Finn's fixed top bar, where a click would land on the bar instead.
    await driver.executeScript('arguments[0].closest("article").scrollIntoView({ block: "center" })', struckHost);
    await sleep(400);
    await (await (await struckHost.getShadowRoot()).findElement(By.css('a.bb-card-struck-title'))).click();
    await sleep(4000);
    const struckId = struckHref?.match(/finnkode=(\d+)/)?.[1];
    check('struck line opens the listing', struckId && (await driver.getCurrentUrl()).includes(struckId), await driver.getCurrentUrl());
  } catch (e) { check('card interaction', false, String(e).slice(0, 200)); }

  // Rent search and listing.
  await go('https://www.finn.no/realestate/lettings/search.html', 5000);
  const rbars = await driver.findElements(By.css('[data-boligbok="card"]'));
  check('rent search card bars render', rbars.length >= 5, `${rbars.length}`);
  const rentHref = await driver.executeScript('const a = document.querySelector("article a.sf-search-ad-link, article a[href*=finnkode]"); return a && a.href');
  if (rentHref) {
    await go(rentHref, 6000);
    const rt = await shadowText('[data-boligbok="panel"]');
    check('listing panel renders (rent)', rt && rt.length > 50, (rt ?? '').slice(0, 160));
    await shot('06-rent-listing');
    try {
      const P = await shadow('[data-boligbok="panel"]');
      await (await P.findElement(By.css('button.bb-mark'))).click();
      await sleep(500);
    } catch (e) { check('rent panel tag', false, String(e).slice(0, 200)); }
  } else check('found a rental link', false);

  // The book.
  try {
    await driver.get(D + '#homes');
  } catch (e) {
    console.log('INFO  cannot navigate to the book directly:', String(e).slice(0, 120));
  }
  await sleep(1500);
  await shot('07-book');
  try {
    const rows = await driver.findElements(By.css('.bb-table tbody tr'));
    check('book lists followed homes', rows.length >= 1, `${rows.length} rows`);
  } catch (e) { console.log('INFO  book DOM not reachable from WebDriver:', String(e).slice(0, 100)); }

  // Background re-check (event page, fetch from finn.no), asked for from the book.
  const rr = await inBook(() => browser.runtime.sendMessage({ type: 'recheck-now' }).then(() => browser.storage.local.get('lastRecheck')).then((r) => r.lastRecheck));
  check('background re-check runs', rr && typeof rr.checked === 'number' && rr.failed === 0, JSON.stringify(rr));
  const badge = await inBook(() => browser.action.getBadgeText({}));
  check('action badge API works', typeof badge === 'string', JSON.stringify(badge));

  // A struck home is marked on other Finn pages too: strike a project's unit.
  await go('https://www.finn.no/realestate/project/ad.html?finnkode=480366688', 6000);
  const unitHref = await driver.executeScript('const a = [...document.querySelectorAll("a[href]")].find((a) => /^(https:\\/\\/www\\.finn\\.no)?\\/\\d{6,}$/.test(a.getAttribute("href"))); return a && a.getAttribute("href")');
  if (unitHref) {
    const unit = unitHref.match(/(\d{6,})/)[1];
    await inBook((id) => chrome.storage.local.set({ ['listing:' + id]: { id, kind: 'buy', url: 'https://www.finn.no/' + id, facts: {}, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: Date.now(), changes: [], rejected: { at: Date.now() } } }), unit);
    await sleep(1500);
    const marked = await driver.executeScript('return document.querySelectorAll("[data-boligbok-struck]").length');
    check('struck home is marked outside search results', marked > 0, `${marked} marked`);
    await shot('08-struck-elsewhere');
  } else console.log('INFO  no unit links on the project page; skipped');

  // Offers and settings render.
  await driver.get(D + '#money').catch(() => {});
  await sleep(800);
  await shot('09-offers');
  await driver.get(D + '#settings').catch(() => {});
  await sleep(800);
  await shot('10-settings');
  // Rental cost model reached storage.
  await go(BUY, 5000);
  const all = await storage();
  const rent = Object.values(all).filter((v) => v && v.kind === 'rent');
  check('rental saved with monthly rent', rent.some((r) => r.facts?.rentMonthly > 0), JSON.stringify(rent.map((r) => r.facts).slice(0, 1)).slice(0, 200));
} catch (e) {
  check('run completed', false, String(e.stack ?? e).slice(0, 500));
  await shot('zz-error').catch(() => {});
} finally {
  await driver.quit();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
