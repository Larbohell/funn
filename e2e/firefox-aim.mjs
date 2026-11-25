// Buying or renting asked once (Lars, 2026-11-23), in a real Firefox on the
// STORE build, with real clicks, against live finn.no: the first saved home
// settles it, the watch question speaks about rent, Boliger has no buy/rent
// tabs and keeps the other kind one quiet link away, Finances follows, the
// walk-through asks first only when unknown, Settings switches and keeps the
// homes. Complements e2e/aim.mjs (Chrome).
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-aim.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + String(d).slice(0, 300) : ''}`);
};
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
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
const settings = async () => (await store()).settings ?? {};
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
async function search(url) {
  await driver.get(url);
  await sleep(4500);
  await dismiss();
  await sleep(2500);
}
/** Saves the n-th card with a real click and returns its finnkode. */
async function saveCard(i) {
  const hosts = await driver.findElements(By.css('[data-boligbok="card"]'));
  const art = await hosts[i].findElement(By.xpath('..'));
  const href = await (await art.findElement(By.css('a[href*="finnkode="]'))).getAttribute('href');
  await driver.executeScript('arguments[0].scrollIntoView({block: "center"})', art);
  await sleep(500);
  await (await (await hosts[i].getShadowRoot()).findElement(By.css('button[data-bb-save]'))).click();
  return href.match(/finnkode=(\d+)/)[1];
}
async function open(hash) {
  await driver.get('about:blank');
  await driver.get(`${D}#${hash}`);
  await sleep(1000);
}
const hedge = /kjøper eller leier|buying or renting a home|selveier eller leie/i;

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
  check('fresh install: not said yet', ((await settings()).aim ?? 'ask') === 'ask', (await settings()).aim);

  // 1. Empty overview: buying or renting asked first, no door to Finn yet.
  await open('homes');
  const doors = await $('.bb-welcome [data-bb-aim]');
  check('empty overview: asks buy or rent first', doors.length === 2 && (await $('.bb-empty a[href*="finn.no"]')).length === 0);

  // 2. The first saved home settles it: a rental.
  await inBook(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, guideDone: true, twinPhotos: 'two', calendarAsked: true } })));
  await search('https://www.finn.no/realestate/lettings/search.html?location=0.20061');
  const rentId = await saveCard(1);
  check('saving a rental saves it', await until(async () => (await store())[`listing:${rentId}`]?.kind === 'rent'));
  check('the first saved home, a rental, means renting', await until(async () => (await settings()).aim === 'rent'), (await settings()).aim);
  const ask = await until(async () => (await ours('.bb-watch-ask'))[0]);
  const askText = ask ? await ask.getText() : '';
  check('the watch question speaks about rent', askText.includes('husleien') && !askText.includes('solgt'), askText);

  // A home for sale saved later doesn't change it.
  await search('https://www.finn.no/realestate/homes/search.html?location=0.20061');
  const buyId = await saveCard(1);
  check('a home for sale saved too', await until(async () => (await store())[`listing:${buyId}`]?.kind === 'buy'));
  await sleep(500);
  check('still renting after saving a home for sale', (await settings()).aim === 'rent');

  // 3. Boliger: no tabs, the other kind one quiet link away.
  await open('homes');
  const tabs = await Promise.all((await $('[role=tab], .bb-kind button')).map((t) => t.getText()));
  check('Boliger: no buy/rent tabs', (await $('.bb-kind')).length === 0 && !tabs.some((t) => /^(Kjøpe|Leie)\b/.test(t)), tabs.join(' | '));
  check('renting: the rental is listed', (await text('.bb-table thead')).includes('Leie') && (await $(`tr[data-id="${rentId}"]`)).length + (await text('.bb-table tbody')).length > 0);
  const quiet = await text('.bb-other-kind');
  check('the home for sale is one quiet line away', quiet.startsWith('Du har også lagret én bolig til salgs.') && quiet.includes('Vis den'), quiet);
  await (await $('[data-bb-other="show"]'))[0].click();
  await sleep(400);
  check('showing it: price column and a line back', !(await text('.bb-table thead')).includes('Leie') && (await text('.bb-other-kind--top')).includes('Tilbake til boligene til leie'), await text('.bb-other-kind--top'));
  await (await $('[data-bb-other="back"]'))[0].click();
  await sleep(400);
  check('back to the rentals', (await text('.bb-table thead')).includes('Leie'));

  // 4. Finances while renting, together.
  await inBook(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, together: true, partner: { name: 'Kari', equity: 0, incomeMonthly: 0 } } })));
  await open('money');
  const money = await text('main');
  check('renting: no equity, no loan offers', !money.includes('Egenkapital') && (await $('#offers')).length === 0);
  check('renting: no ownership slider, no samboeravtale link', (await $('#bb-own')).length === 0 && (await $('a[href="#agreement"]')).length === 0);
  check('renting: who pays the rent, and a rent budget', (await $('input[name="rentPayBy"]')).length === 2 && /husleie/i.test(money), money.slice(0, 200).replace(/\n/g, ' | '));
  check('renting: no hedging', !hedge.test(money));

  // 5. Settings: switch to buying, the homes stay.
  await open('settings');
  const before = Object.keys(await store()).filter((k) => k.startsWith('listing:')).length;
  const aims = await $('input[name="aim"]');
  check('settings: renting chosen', aims.length === 2 && (await aims[1].isSelected()));
  await aims[0].click();
  check('settings: buying saved', await until(async () => (await settings()).aim === 'buy'));
  check('switching keeps the homes', Object.keys(await store()).filter((k) => k.startsWith('listing:')).length === before);
  await open('money');
  const buying = await text('main');
  check('buying: equity, loan offers and the samboeravtale', buying.includes('Egenkapital') && (await $('#offers')).length === 1 && (await $('a[href="#agreement"]')).length === 1);
  check('buying: no hedging', !hedge.test(buying));
  await open('homes');
  check('buying: the rental is the quiet line now', (await text('.bb-other-kind')).startsWith('Du har også lagret én bolig til leie.'), await text('.bb-other-kind'));

  // 6. Mixed homes, not said: asked once in Boliger.
  await inBook(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, aim: 'ask' } })));
  await open('homes');
  check('mixed and not said: asked once', (await $('.bb-aim-ask')).length === 1 && (await text('.bb-aim-ask h2')) === 'Skal du kjøpe eller leie?');
  await (await $('.bb-aim-ask [data-bb-aim="rent"]'))[0].click();
  check('the answer is saved', await until(async () => (await settings()).aim === 'rent'));
  await sleep(300);
  check('and the question is gone', (await $('.bb-aim-ask')).length === 0);
  await open('homes');
  check('not asked again', (await $('.bb-aim-ask')).length === 0);

  // 7. The walk-through asks first only when unknown; renting skips the loan.
  await inBook(() => browser.storage.local.clear().then(() => browser.storage.local.set({ settings: { twinPhotos: 'two', calendarAsked: true } })));
  await open('money');
  check('walk-through starts with buy or rent', (await text('#bb-guide-q')).includes('kjøpe eller leie'));
  await (await $('.bb-guide [data-bb-aim="rent"]'))[0].click();
  await sleep(300);
  check('then alone or together, about renting', (await text('#bb-guide-q')).includes('Leier du alene'));
  await (await $('.bb-guide-tile'))[0].click();
  await sleep(300);
  check('renting asks take-home pay, not equity', (await text('#bb-guide-q')).includes('utbetalt'), await text('#bb-guide-q'));
  check('renting alone is four questions', (await text('.bb-guide-count')) === '3 av 4', await text('.bb-guide-count'));
  await (await $('.bb-guide-nav button[type=submit]'))[0].click();
  await sleep(350);
  check('then what you want left once the rent is paid', (await text('#bb-guide-q')).includes('når husleia er betalt'), await text('#bb-guide-q'));
  await inBook(() => browser.storage.local.clear().then(() => browser.storage.local.set({ settings: { aim: 'buy', twinPhotos: 'two', calendarAsked: true } })));
  await open('money');
  check('known already: starts with alone or together', (await text('#bb-guide-q')).includes('Kjøper du alene'));

  // 8. English and dark, with the quiet line.
  await inBook(
    (ids) =>
      browser.storage.local.set({
        settings: { aim: 'rent', locale: 'en', theme: 'dark', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true },
        ...Object.fromEntries(ids.map(([id, kind]) => [`listing:${id}`, { id, kind, url: `https://www.finn.no/${id}`, facts: { address: `Testveien ${id.slice(-1)}`, city: 'Oslo', askingPrice: kind === 'buy' ? 4000000 : undefined, rentMonthly: kind === 'rent' ? 16000 : undefined, status: 'active' }, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: Date.now(), changes: [] }])),
      }),
    [['100000001', 'rent'], ['100000002', 'rent'], ['100000003', 'buy']],
  );
  await open('homes');
  check('en: the quiet line', (await text('.bb-other-kind')).startsWith('You also saved one home for sale.'), await text('.bb-other-kind'));
  const bg = await driver.executeScript('return getComputedStyle(document.body).backgroundColor');
  check('dark theme applies', /rgb\((\d+), (\d+), (\d+)\)/.test(bg) && Number(bg.match(/\d+/)[0]) < 80, bg);
  const over = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth');
  check('no sideways scroll', over <= 0, `${over}px`);
  await open('money');
  check('en: renting wording, no hedging', /rent/i.test(await text('main')) && !/buying or renting/i.test(await text('main')));
} catch (e) {
  check('crashed', false, e.message);
} finally {
  await driver.quit();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
