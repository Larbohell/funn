// Runs the Firefox build in a real Firefox (via geckodriver) against live finn.no
// and checks the main flows. Used by .github/workflows/firefox.yml, since Firefox
// can't be downloaded in every sandbox. Locally:
//   npx wxt build -b firefox --mode e2e && npm i --no-save selenium-webdriver@4 && node e2e/firefox.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, until } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');

const ext = resolve(process.env.EXT ?? '.output/firefox-mv3-e2e');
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
  writeFileSync(`${out}/${name}.png`, await driver.takeScreenshot(), 'base64');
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
/** Runs code in the extension's own page (has `browser.*`). */
async function inExt(fn, ...args) {
  const cur = await driver.getWindowHandle();
  await driver.switchTo().newWindow('tab');
  await driver.get(D);
  await sleep(500);
  const r = await driver.executeAsyncScript(
    `const done = arguments[arguments.length - 1]; (${fn}).apply(null, Array.from(arguments).slice(0, -1)).then(done, (e) => done({ error: String(e) }));`,
    ...args,
  );
  await driver.close();
  await driver.switchTo().window(cur);
  return r;
}
const storage = () => inExt(() => browser.storage.local.get(null));
async function shadow(sel) {
  const host = await driver.wait(until.elementLocated(By.css(sel)), 8000);
  return host.getShadowRoot();
}
async function shadowText(sel) {
  return driver.executeScript(`const h = document.querySelector(arguments[0]); return h && h.shadowRoot ? h.shadowRoot.textContent : null;`, sel);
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

  const access = await inExt(() => browser.permissions.contains({ origins: ['https://www.finn.no/*'] }));
  check('site access to finn.no granted', access === true, JSON.stringify(access));

  // Buy listing: sidebar, tag, note.
  const BUY = process.env.LISTING ?? 'https://www.finn.no/realestate/homes/ad.html?finnkode=481331672';
  await go(BUY, 6000);
  const panelText = await shadowText('[data-boligbok="panel"]');
  check('listing panel renders (buy)', panelText && panelText.length > 50, (panelText ?? '').slice(0, 160));
  check('panel shows a monthly cost', /kr|mnd/i.test(panelText ?? ''));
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
  await go('https://www.finn.no/realestate/homes/search.html?location=0.20061', 5000);
  await sleep(1500);
  const bars = await driver.findElements(By.css('[data-boligbok="card"]'));
  check('search card bars render', bars.length >= 5, `${bars.length}`);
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
    await (await b2.findElement(By.css('button[aria-label="Ikke aktuell"]'))).click();
    await sleep(800);
    const struck = await driver.executeScript('return document.querySelectorAll("article[data-bb-struck]").length');
    check('strike folds the card', struck >= 1, `${struck}`);
    await shot('05-search-struck');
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
  await driver.get(D + '#homes');
  await sleep(1500);
  const rows = await driver.findElements(By.css('.bb-table tbody tr'));
  check('book lists followed homes', rows.length >= 1, `${rows.length} rows`);
  await shot('07-book');
  const kinds = await driver.findElements(By.css('.bb-kind button'));
  if (kinds.length > 1) { await kinds[1].click(); await sleep(500); await shot('08-book-rent'); await kinds[0].click(); await sleep(300); }

  // Background re-check (event page, fetch from finn.no).
  const rr = await inExt(async () => {
    await browser.runtime.sendMessage({ type: 'recheck-now' });
    return (await browser.storage.local.get('lastRecheck')).lastRecheck;
  });
  check('background re-check runs', rr && typeof rr.checked === 'number' && !rr.error, JSON.stringify(rr));

  // Offers and settings render.
  await driver.get(D + '#offers');
  await sleep(800);
  check('offers view renders', (await driver.findElements(By.css('.bb-offer-form input'))).length >= 4);
  await shot('09-offers');
  await driver.get(D + '#settings');
  await sleep(800);
  await shot('10-settings');
  const bodyText = await driver.executeScript('return document.body.innerText');
  check('settings view renders', bodyText.length > 100);

  // Toolbar badge state is readable (action API present).
  const badge = await inExt(() => browser.action.getBadgeText({}));
  check('action badge API works', typeof badge === 'string', JSON.stringify(badge));
} catch (e) {
  check('run completed', false, String(e.stack ?? e).slice(0, 500));
  await shot('zz-error').catch(() => {});
} finally {
  await driver.quit();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
