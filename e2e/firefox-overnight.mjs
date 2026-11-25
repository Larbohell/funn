// The overnight polish of 23–24 Nov 2026 in a real Firefox on the STORE build,
// with real clicks against live finn.no. Same checks as e2e/overnight.mjs.
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-overnight.mjs
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const req = createRequire(import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + String(d).slice(0, 240) : ''}`);
};
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true)
  .setPreference('browser.download.folderList', 2)
  .setPreference('browser.download.dir', mkdtempSync(resolve(tmpdir(), 'funn-ff-ics-')))
  .setPreference('browser.download.useDownloadDir', true)
  .setPreference('browser.download.always_ask_before_handling_new_types', false)
  .setPreference('browser.helperApps.neverAsk.saveToDisk', 'text/calendar');
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) =>
  driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
async function dismiss() {
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try {
      await driver.switchTo().frame(f);
      const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]'));
      if (b.length) {
        await b[0].click();
        await sleep(600);
      }
    } catch {}
    await driver.switchTo().defaultContent();
  }
}
async function ours(sel, host = '[data-boligbok]') {
  const out = [];
  for (const h of await driver.findElements(By.css(host))) {
    let r;
    try {
      r = await h.getShadowRoot();
    } catch {
      continue;
    }
    out.push(...(await r.findElements(By.css(sel))));
  }
  return out;
}
const $ = (css) => driver.findElements(By.css(css));
const text = async (css) => ((await $(css))[0] ? (await (await $(css))[0].getText()).replace(/ /g, ' ') : '');
let main, book;
async function inBook(fn, ...a) {
  await driver.switchTo().window(book);
  const v = await exec(fn, ...a);
  await driver.switchTo().window(main);
  return v;
}
const store = () => inBook(() => browser.storage.local.get(null));
const reset = (settings) => inBook((s) => browser.storage.local.clear().then(() => browser.storage.local.set({ settings: s })), settings);
const patch = (p) => inBook((p) => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, ...p } })), p);
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
async function go(url) {
  await driver.get(url);
  await sleep(4500);
  await dismiss();
  await sleep(2500);
}
async function open(hash) {
  await driver.get('about:blank');
  await driver.get(`${D}#${hash}`);
  await sleep(1000);
}
const rect = (el) => driver.executeScript('const r = arguments[0].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };', el);
const answered = { guideDone: true, twinPhotos: 'two', calendarAsked: true };
const LETTINGS = 'https://www.finn.no/realestate/lettings/search.html?location=0.20061';
const html = await (await fetch(LETTINGS, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const rentalId = [...new Set([...html.matchAll(/finnkode=(\d{8,})/g)].map((m) => m[1]))][2];

try {
  await driver.installAddon(ext, true);
  await sleep(2500);
  const hs = await driver.getAllWindowHandles();
  main = hs[0];
  for (const h of hs.slice(1)) {
    await driver.switchTo().window(h);
    await driver.close();
  }
  await driver.switchTo().window(main);
  await driver.switchTo().newWindow('tab');
  book = await driver.getWindowHandle();
  await driver.get(D);
  await sleep(800);
  await driver.switchTo().window(main);

  // 1a. Rental listing panel.
  await reset(answered);
  await go(`https://www.finn.no/realestate/lettings/ad.html?finnkode=${rentalId}`);
  await (await ours('.bb-panel [data-bb-save]'))[0].click();
  check('rental listing: saved', await until(async () => (await store())[`listing:${rentalId}`]?.kind === 'rent'));
  const band = await until(async () => (await ours('.bb-watch-ask p'))[0]);
  const bandText = band ? await band.getText() : '';
  check('rental listing: the watch question asks about the rent', /husleia/.test(bandText), bandText);

  // 1b + 7. Rental search toast and drop note.
  await reset(answered);
  await go(LETTINGS);
  const hosts = await $('[data-boligbok="card"]');
  const art = await hosts[1].findElement(By.xpath('..'));
  const id = (await (await art.findElement(By.css('a[href*="finnkode="]'))).getAttribute('href')).match(/finnkode=(\d+)/)[1];
  await driver.executeScript('arguments[0].scrollIntoView({block: "center"})', art);
  await sleep(500);
  await (await (await hosts[1].getShadowRoot()).findElement(By.css('button[data-bb-save]'))).click();
  check('rental search: saved', await until(async () => !!(await store())[`listing:${id}`]));
  const toast = await until(async () => (await ours('.bb-watch-ask--toast p'))[0]);
  const toastText = toast ? await toast.getText() : '';
  check('rental search: the toast asks about the rent', /husleia/.test(toastText), toastText);
  await inBook(
    (id) => {
      const key = `listing:${id}`;
      return browser.storage.local.get(key).then((r) => browser.storage.local.set({ [key]: { ...r[key], facts: { ...r[key].facts, rentMonthly: 99000 }, changes: [] } }));
    },
    id,
  );
  await sleep(900);
  const drop = await until(async () => (await (await hosts[1].getShadowRoot()).findElements(By.css('.bb-card-drop')))[0]);
  check('rental card: the drop says "lagret"', !!drop && (await drop.getText()).includes('lavere enn da du lagret den'), drop ? await drop.getText() : 'none');
  check('rental card: its note says the rent dropped', !!drop && /^Husleia har gått ned/.test((await drop.getAttribute('data-bb-tip')) ?? ''));

  // 2. Card note sheet.
  await reset(answered);
  await go('https://www.finn.no/realestate/homes/search.html?location=0.20061');
  const h2 = (await $('[data-boligbok="card"]'))[1];
  await driver.executeScript('arguments[0].parentElement.scrollIntoView({block: "center"})', h2);
  await sleep(500);
  await (await (await h2.getShadowRoot()).findElement(By.css('button[aria-label="Notat"]'))).click();
  await sleep(500);
  await driver.actions().sendKeys('Fin utsikt').perform();
  await sleep(1600);
  const savedEl = (await ours('.bb-pop--note .bb-saved'))[0];
  const sheetEl = (await ours('.bb-pop--note'))[0];
  const s = savedEl && (await rect(savedEl));
  const sh = sheetEl && (await rect(sheetEl));
  check('card note: "Lagret" sits inside the sheet', !!s && !!sh && s.y >= sh.y && s.y + s.h <= sh.y + sh.h, JSON.stringify({ s, sh }));

  // The book.
  await reset({ ...answered, aim: 'buy' });
  await open('homes');
  check('empty overview: the intro is one sentence', ((t) => t.endsWith('.') && !/\.\s/.test(t))((await text('.bb-empty p')).trim()), await text('.bb-empty p'));
  await inBook(() =>
    browser.storage.local.set({
      'listing:100000001': { id: '100000001', kind: 'buy', url: 'https://www.finn.no/100000001', facts: { address: 'Testveien 1', city: 'Oslo', askingPrice: 4000000, status: 'active' }, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: Date.now(), changes: [] },
    }),
  );
  await open('homes');
  check('Boliger, question unanswered: no "slått av" line', !(await text('main')).includes('Automatisk sjekk er slått av'));
  await patch({ autoCheckAsked: true, autoCheck: false });
  await open('homes');
  check('Boliger, answered no: the "slått av" line shows', (await text('main')).includes('Automatisk sjekk er slått av'));

  await inBook(() => browser.storage.local.set({ offers: { amount: 3000000, offers: [{ id: 'a', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }, { id: 'b', bank: 'Nordea', ratePct: 5.1, years: 25, feeMonthly: 60, setupFee: 0 }], selected: 'a' } }));
  await open('money');
  const money = await text('main');
  check('Pengene dine: the hint is one sentence', money.includes('Det du selv legger i kjøpet, og hvordan måneden din ser ut.') && !money.includes('Renten, nedbetalingstiden og termingebyret kommer fra'));
  check('Lånetilbud: no comparison-site claim, no footnote', !money.includes('sammenlign lån') && !money.includes('Kostnad over lånetiden er alle renter'));
  await open('viewings');
  check('Visninger: no hint under the download button', !(await text('main')).includes('Åpne filen, så legger kalenderen'));
  await patch({ aim: 'rent', together: true, rentPayBy: 'equal' });
  await open('money');
  const rent = await text('main');
  // With a pay row the names sit in the table header, named for screen readers.
  const nameLabels = await driver.executeScript(() => [...document.querySelectorAll('.bb-buyers input')].map((e) => e.getAttribute('aria-label') ?? e.closest('label')?.innerText ?? ''));
  check('renting together: "Ditt fornavn" and "Den andres fornavn"', nameLabels.some((l) => l.includes('Ditt fornavn')) && nameLabels.some((l) => l.includes('Den andres')), nameLabels.join(' | '));
  await open('settings');
  check('Settings: "Outlook-appen"', (await text('main')).includes('Apple Kalender, Outlook-appen og de fleste andre'));
  await patch({ locale: 'en', aim: 'buy', together: false });
  await open('settings');
  check('en: "the Outlook app"', (await text('main')).includes('the Outlook app'));
} catch (e) {
  check('crashed', false, e.message);
} finally {
  await driver.quit();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
