// The Finances walk-through in a real Firefox, on the STORE build, with real
// clicks and keys: whole page until finished or skipped, alone or together
// first, the pair's questions, answers stored, not shown again. Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-guide.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000002', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`);
};
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US');
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) =>
  driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const $ = (css) => driver.findElements(By.css(css));
const text = async (css) => ((await $(css))[0] ? (await $(css))[0].getText() : '');
const label = (t) => driver.findElement(By.xpath(`//label[normalize-space(.)="${t}" or span[normalize-space(.)="${t}"]]//input`));
const next = async () => {
  await (await $('.bb-guide-nav button[type=submit]'))[0].click();
  await sleep(350);
};
const settings = async () => (await exec(() => browser.storage.local.get('settings'))).settings ?? {};
async function fresh(seed) {
  await driver.get(D);
  await sleep(600);
  // Buying is already known here (from a saved home or the empty overview);
  // the buy-or-rent first question is covered by e2e/aim.mjs.
  seed = { ...seed, settings: { aim: 'buy', ...(seed?.settings ?? {}) } };
  await exec((s) => browser.storage.local.clear().then(() => s && browser.storage.local.set(s)), seed);
  await driver.get(D + '#money');
  await driver.navigate().refresh();
  await sleep(1200);
}
const restCount = async () => (await $('.bb-buyers, .bb-money-grid, .bb-money-offers, .bb-lede')).length;
try {
  await driver.installAddon(ext, true);
  await sleep(2500);
  const hs = await driver.getAllWindowHandles();
  for (const h of hs.slice(1)) {
    await driver.switchTo().window(h);
    await driver.close();
  }
  await driver.switchTo().window(hs[0]);

  await fresh();
  check('new user: walk-through is the whole page', (await $('.bb-guide')).length === 1 && (await restCount()) === 0);
  check('first question: alone or together, six questions', (await text('.bb-guide-step h2')).includes('er dere to') && (await text('.bb-guide-count')) === '1 av 6');
  await driver.findElement(By.xpath('//button[contains(., "Vi er to")]')).click();
  await sleep(350);
  check('one click on "Vi er to" goes on, eight questions', (await text('.bb-guide-count')) === '2 av 8' && (await $('.bb-guide-tile svg')).length === 0);

  await driver.switchTo().activeElement().sendKeys('Kari');
  await (await label('Den andres')).sendKeys('Ola');
  await next();
  await (await label('Kari, kr')).sendKeys('600000');
  await (await label('Ola, kr')).sendKeys('200000');
  check('amounts group while typing', (await (await label('Kari, kr')).getAttribute('value')).replace(/\s/g, ' ') === '600 000');
  await next();
  const s = await settings();
  check('together, names and both equities stored', s.together === true && s.myName === 'Kari' && s.partner?.name === 'Ola' && s.equity === 600000 && s.partner?.equity === 200000, JSON.stringify(s));
  check('ownership starts at 75 / 25', (await text('.bb-guide-own .bb-num')).includes('Kari 75 % · Ola 25 %'));
  await (await label('Likt')).click();
  check('equal split hides the share, count stays eight', (await $('#bb-guide-own')).length === 0 && (await text('.bb-guide-count')) === '4 av 8');
  await next();
  check('then take-home pay, for the two of you', (await text('.bb-guide-step h2')).includes('utbetalt'), await text('.bb-guide-step h2'));
  await next();
  check('then what you want left', (await text('.bb-guide-step h2')).includes('ønsker dere å ha igjen'), await text('.bb-guide-step h2'));
  await next();
  check('rate question to the two of you', (await text('.bb-guide-step h2')).includes('tilbudt dere'));
  await (await label('Rente, %')).sendKeys('4,9');
  const typed = await (await label('Rente, %')).getAttribute('value');
  check('rate field takes a decimal comma', typed === '4,9', typed);
  await (await label('Rente, %')).sendKeys(Key.ENTER);
  await sleep(600);
  check('last: yearly income, 8 av 8', (await text('.bb-guide-step h2')).includes('tjener dere i året') && (await text('.bb-guide-count')) === '8 av 8', await text('.bb-guide-step h2'));
  await next();
  await sleep(300);
  const all = await exec(() => browser.storage.local.get(null));
  check('finished: split, offer and guideDone stored', all.settings?.payBy === 'equal' && all.settings?.rentPayBy === 'equal' && all.settings?.guideDone === true && all.offers?.offers?.[0]?.ratePct === 4.9, JSON.stringify({ payBy: all.settings?.payBy, rent: all.settings?.rentPayBy, offers: all.offers }));
  check('finished: the page is back', (await $('.bb-guide')).length === 0 && (await $('.bb-people')).length === 1);
  await driver.navigate().refresh();
  await sleep(1200);
  check('finished: not shown again', (await $('.bb-guide')).length === 0);

  await fresh();
  await driver.findElement(By.xpath('//button[contains(., "Vi er to")]')).click();
  await sleep(350);
  await next();
  await (await label('Du, kr')).sendKeys('300000');
  await next();
  await driver.get(D + '#book');
  await sleep(600);
  await driver.get(D + '#money');
  await driver.navigate().refresh();
  await sleep(1200);
  check('left half-way: still the whole page, answers kept', (await $('.bb-guide')).length === 1 && (await restCount()) === 0 && (await settings()).equity === 300000);

  await fresh();
  await (await $('.bb-guide-top button'))[0].click();
  await sleep(400);
  check('skip: page back and stored', (await $('.bb-guide')).length === 0 && (await restCount()) > 0 && (await settings()).guideDone === true);
  await driver.findElement(By.xpath('//button[contains(., "steg for steg")]')).click();
  await sleep(400);
  check('reopen: whole page again', (await $('.bb-guide')).length === 1 && (await restCount()) === 0);

  await fresh({ settings: { locale: 'nb', together: true, partner: { name: 'Ola', equity: 1, incomeMonthly: 0 } } });
  check('existing pair: not walked through', (await $('.bb-guide')).length === 0);
} catch (e) {
  fails++;
  console.log('FAIL  crashed —', e.message);
} finally {
  await driver.quit();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
