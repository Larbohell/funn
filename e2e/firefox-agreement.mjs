// The samboeravtale in a real Firefox, on the STORE build, with real clicks:
// it opens from Finances, the saved homes can be searched, a home can be typed
// in, a LIVE Finn link can be pasted (that one page is read and nothing else),
// the questions reuse what Funn knows, and the PDF downloads in nb and en.
// Firefox's own network log proves which hosts were contacted. Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 MOZ_LOG=nsHttp:3,sync MOZ_LOG_FILE=/tmp/ffhttp \
//        node e2e/firefox-agreement.mjs
// Firefox and geckodriver must be on PATH (see e2e/firefox-features.mjs for the
// proxy CA note). Without MOZ_LOG the network check is skipped.
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`);
};

// A live listing for sale in Oslo.
const search = await (await fetch('https://www.finn.no/realestate/homes/search.html?location=0.20061', { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
// Only plain homes ads: a new-build unit (projectsingle) has no page under homes/ad.html.
const live = [...new Set([...search.matchAll(/realestate\/homes\/ad\.html\?finnkode=(\d{8,})/g)].map((m) => m[1]))][5];
if (!live) throw new Error('no live listing found');

const downloads = mkdtempSync(resolve(tmpdir(), 'funn-ff-dl-'));
const opts = new firefox.Options()
  .addArguments('-headless')
  .windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en')
  .setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('browser.download.folderList', 2)
  .setPreference('browser.download.dir', downloads)
  .setPreference('browser.download.useDownloadDir', true)
  .setPreference('browser.download.always_ask_before_handling_new_types', false)
  .setPreference('browser.helperApps.neverAsk.saveToDisk', 'application/pdf')
  .setPreference('pdfjs.disabled', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) =>
  driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const $ = (css) => driver.findElement(By.css(css));
const $$ = (css) => driver.findElements(By.css(css));
const byLabel = async (text, n = 0) => {
  const labels = await driver.findElements(By.xpath(`//label[normalize-space(.//span[1])=${JSON.stringify(text)}] | //label[normalize-space(.)=${JSON.stringify(text)}]`));
  const l = labels[n];
  const inputs = await l.findElements(By.css('input'));
  if (inputs.length) return inputs[0];
  const id = await l.getAttribute('for');
  return driver.findElement(By.id(id));
};
const button = (text) => driver.findElement(By.xpath(`//button[normalize-space(.)=${JSON.stringify(text)}]`));
const next = async () => {
  await (await $('.bb-guide-nav button[type=submit]')).click();
  await sleep(350);
};
const question = async () => (await $('.bb-guide-step h2')).getText();
const paper = async () => (await (await $('.bb-deal-side .bb-paper')).getText()).replace(/ /g, ' ');
const store = () => exec(() => browser.storage.local.get(null));
const typeInto = async (el, text) => {
  await el.clear();
  await el.sendKeys(text);
  await sleep(150);
};
const waitFor = async (fn, ms = 25000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await fn().catch(() => false)) return true;
  return false;
};
const pdfs = () => readdirSync(downloads).filter((f) => f.endsWith('.pdf'));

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
  await sleep(800);
  const now = Date.now();
  const listing = (id, address, price, own, extra = {}) => ({
    id,
    kind: 'buy',
    url: `https://www.finn.no/${id}`,
    facts: { address, city: 'Oslo', postalCode: '0560', askingPrice: price, salesCosts: Math.round(price * 0.025), ownershipType: own, ...extra },
    note: '',
    tags: [],
    overrides: {},
    addedAt: now,
    updatedAt: now - Number(id.slice(-2)),
    changes: [],
  });
  const seed = {
    settings: { together: true, myName: 'Åse', partner: { name: 'Bjørn', equity: 200000, incomeMonthly: 0 }, equity: 600000, ownershipPct: 50, payBy: 'equal', guideDone: true, calendarAsked: true },
    offers: { amount: 0, offers: [{ id: 'x', bank: 'Sparebanken Øst', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'x' },
  };
  for (let i = 0; i < 9; i++) seed[`listing:1000000${10 + i}`] = listing(`1000000${10 + i}`, `Testveien ${i + 1}`, 3_000_000 + i * 100_000, 'Eier (Selveier)');
  seed['listing:100000099'] = listing('100000099', 'Sannergata 3', 3_600_000, 'Andel', { sharedDebt: 850000 });
  seed['listing:200000001'] = { ...listing('200000001', 'Leieveien 1', 0, ''), kind: 'rent' };
  await exec(async (s) => {
    await browser.storage.local.clear();
    await browser.storage.local.set(s);
  }, seed);

  // --- Entry from Finances -------------------------------------------------
  await driver.get(D + '#money');
  await driver.navigate().refresh();
  await sleep(1200);
  const entry = await driver.findElements(By.xpath('//a[contains(., "Lag den enkelt her")]'));
  check('Finances links to the agreement when buying together', entry.length === 1);
  await entry[0].click();
  await sleep(600);
  check('the link opens the agreement', (await driver.getCurrentUrl()).endsWith('#agreement') && (await question()).includes('samboeravtale'));
  check('Økonomi stays marked', (await (await $('.bb-nav a[aria-current=page]')).getText()) === 'Økonomi');
  await next();

  // --- Saved homes: search and pick ----------------------------------------
  check('asks which home they bought', (await question()).includes('Hvilken bolig kjøpte dere'));
  check('lists only homes for sale', (await $$('.bb-deal-home')).length === 10, (await $$('.bb-deal-home')).length);
  check('Neste waits for a home', !(await (await $('.bb-guide-nav button[type=submit]')).isEnabled()));
  const searchBox = await $('.bb-deal-search input');
  await typeInto(searchBox, 'veien 4');
  check('search narrows the list', (await $$('.bb-deal-home')).length === 1);
  await typeInto(searchBox, 'zzz');
  check('a search with no match says so', (await (await $('.bb-deal-homes')).getText()).includes('Ingen av boligene dine passer søket'));
  await typeInto(searchBox, 'sanner');
  await (await $('.bb-deal-home')).click();
  await sleep(200);
  check('the home is chosen', (await $$('.bb-deal-home[aria-checked=true]')).length === 1);
  check('the preview shows the address', (await paper()).includes('Sannergata 3, 0560 Oslo'));
  const congrats = async () => (await (await $('.bb-deal-congrats')).getText()).replace(/\u00a0/g, ' ');
  check('congratulates them on the home, by first name', (await congrats()) === 'Gratulerer med Sannergata 3, Åse og Bjørn! Håper dere får det godt der.', await congrats());

  // --- Manual entry --------------------------------------------------------
  await (await button('Skriv inn selv')).click();
  await sleep(200);
  await typeInto(await byLabel('Adresse'), 'Hytteveien 4');
  await typeInto(await byLabel('Postnummer'), '2609');
  await typeInto(await byLabel('Sted'), 'Lillehammer');
  check('a typed home fills the preview', (await paper()).includes('Hytteveien 4, 2609 Lillehammer'));
  check('no saved home stays chosen', (await $$('.bb-deal-home[aria-checked=true]')).length === 0);
  check('a typed home is congratulated too', (await congrats()).startsWith('Gratulerer med Hytteveien 4, Åse og Bjørn!'), await congrats());

  // --- Paste a live Finn link ----------------------------------------------
  await (await button('Lim inn lenken fra Finn')).click();
  await sleep(200);
  const url = await byLabel('Lenken til annonsen, eller finnkoden');
  await typeInto(url, 'https://example.com/123456789');
  await (await button('Hent boligen')).click();
  await sleep(300);
  check('a foreign link is refused', (await $$('.bb-deal-warn')).length === 1);
  await typeInto(url, `https://www.finn.no/realestate/homes/ad.html?finnkode=${live}`);
  await url.sendKeys(Key.ENTER);
  const got = await waitFor(async () => (await $$('.bb-deal-picked')).length === 1);
  const picked = got ? await (await $('.bb-deal-picked')).getText() : '';
  check('a live Finn link fills the home', got && (await paper()).includes(picked.split(',')[0]), picked);
  const reg = (await store()).agreement;
  check('a pasted home is congratulated too', (await congrats()).startsWith(`Gratulerer med ${picked.split(',')[0]}, Åse og Bjørn!`), await congrats());
  check('and its register numbers', !!(reg.company && reg.orgNo) || !!(reg.gnr && /^\d{4}$/.test(reg.kommune ?? '')), JSON.stringify({ g: reg.gnr, b: reg.bnr, n: reg.snr, k: reg.kommune, c: reg.company, s: reg.shareNo, o: reg.orgNo }));
  // Back to the saved co-op, by keyboard.
  await typeInto(await $('.bb-deal-search input'), 'sanner');
  await (await $('.bb-deal-search input')).sendKeys(Key.TAB);
  await driver.switchTo().activeElement().sendKeys(Key.SPACE);
  await sleep(250);
  check('a saved home can be picked with Tab and Space', (await $$('.bb-deal-home[aria-checked=true]')).length === 1);
  check('the register numbers from the pasted home are gone', !(await store()).agreement.orgNo && !(await store()).agreement.gnr);
  await next();

  // --- The questions -------------------------------------------------------
  check('names come from Finances', (await (await byLabel('Fullt navn')).getAttribute('value')) === 'Åse');
  await typeInto(await byLabel('Fullt navn'), 'Åse Ødegård');
  await typeInto(await byLabel('Født'), '01.02.1990');
  await typeInto(await byLabel('Født', 1), '03.04.1991');
  await (await byLabel('Ja')).click();
  await next();
  check('the full name is written back to Finances', (await store()).settings.myName === 'Åse Ødegård');
  check('asks what they paid, by address', (await question()).includes('Sannergata 3'));
  check('co-op asks the shared debt', ((await (await byLabel('Andel av fellesgjeld, kr')).getAttribute('value')) ?? '').replace(/\s/g, '') === '850000');
  await next();
  check('co-op asks for the share', (await question()).includes('andel'));
  await typeInto(await byLabel('Borettslaget'), 'Sannergata Borettslag');
  await next();
  check('equity from Finances', ((await (await byLabel('Åse Ødegård, kr')).getAttribute('value')) ?? '').replace(/\s/g, '') === '600000');
  await next();
  check('bank from the loan offer', (await (await byLabel('Bank')).getAttribute('value')) === 'Sparebanken Øst');
  await next();
  check('shares step', (await question()).includes('Hvor mye eier'));
  check('unequal equity, paid back first: asks about inflation', (await $$('input[name=bb-deal-kpi]')).length === 2);
  await (await byLabel('Ja, justert etter prisstigningen')).click();
  await sleep(250);
  check('the preview follows KPI', (await paper()).includes('konsumprisindeksen'));
  await next();
  check('costs step', (await question()).includes('faste utgiftene'));
  await next();
  check('breakup step', (await question()).includes('hvem får overta'));
  const deadline = (await (await $('.bb-deal-deadline')).getText()).replace(/\u00a0/g, ' ');
  check('the usual three months is said plainly', deadline.includes('tre måneder') && (await $$('input[name=bb-deal-months]')).length === 0, deadline);
  await (await button('Ønsker dere en annen frist?')).click();
  await sleep(200);
  check('another deadline offers two, three and six months', (await $$('input[name=bb-deal-months]')).length === 3);
  await (await byLabel('seks måneder')).click();
  await sleep(200);
  check('the sentence follows the choice', (await (await $('.bb-deal-deadline')).getText()).includes('seks måneder'));
  await next();

  // --- Review and PDFs -----------------------------------------------------
  const full = (await (await $('.bb-paper--full')).getText()).replace(/ /g, ' ');
  check('review shows the whole agreement', full.includes('§ 11') && full.includes('Vedlegg'));
  check('the answers are in it', ['Åse Ødegård', '01.02.1990', 'Sannergata Borettslag', 'Sparebanken Øst', 'Vi har barn sammen', 'konsumprisindeksen', 'forsinkelsesrente', 'seks måneder'].every((s) => full.includes(s)));
  await (await button('Last ned PDF')).click();
  check('nb PDF downloads', await waitFor(async () => pdfs().length === 1, 10000), pdfs().join(', '));
  await (await button('English')).click();
  await sleep(300);
  check('English version', (await (await $('.bb-paper--full')).getText()).includes('Cohabitation agreement'));
  await (await button('Last ned PDF')).click();
  check('en PDF downloads', await waitFor(async () => pdfs().length === 2, 10000), pdfs().join(', '));
  for (const f of pdfs()) {
    const pdf = readFileSync(resolve(downloads, f), 'latin1');
    check(`${f} is a whole PDF with the names`, pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF') && pdf.includes('\xc5se \xd8deg\xe5rd'));
  }
  check('files are named after the home', pdfs().sort().join(',') === 'cohabitation-agreement-sannergata-3.pdf,samboeravtale-sannergata-3.pdf', pdfs().join(', '));
  await (await button('Norsk')).click();

  // --- English UI: the congratulation line ------------------------------------
  await exec(async () => {
    const { settings } = await browser.storage.local.get('settings');
    await browser.storage.local.set({ settings: { ...settings, locale: 'en' } });
  });
  await driver.get(D + '#money');
  await driver.get(D + '#agreement');
  await driver.navigate().refresh();
  await sleep(800);
  await next();
  const enLine = await congrats();
  check('English congratulation', enLine === 'Congratulations on Sannergata 3, Åse and Bjørn! We hope you’ll be happy there.', enLine);
  await exec(async () => {
    const { settings } = await browser.storage.local.get('settings');
    await browser.storage.local.set({ settings: { ...settings, locale: 'nb' } });
  });

  // --- Narrow window ---------------------------------------------------------
  await driver.manage().window().setRect({ width: 420, height: 900 });
  await sleep(400);
  const over = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth');
  check('no sideways scroll in a narrow window', over <= 0, `${over}px`);
} finally {
  await driver.quit();
}

// --- What Firefox itself contacted ---------------------------------------------
const log = process.env.MOZ_LOG_FILE;
if (log) {
  const files = readdirSync(resolve(log, '..')).filter((f) => f.startsWith(resolve(log).split('/').pop()));
  const uris = new Set();
  for (const f of files) for (const m of readFileSync(resolve(log, '..', f), 'utf8').matchAll(/uri=(https?:\/\/[^\s\]]+)/g)) uris.add(m[1]);
  const finn = [...uris].filter((u) => u.startsWith('https://www.finn.no/'));
  // Firefox's own update, telemetry and safe-browsing calls are not ours.
  const ours = [...uris].filter((u) => !/mozilla\.(com|net|org)|firefox\.com|services\.mozilla|mozaws\.net|googleapis\.com\/safebrowsing|digicert|ocsp|example\.com/.test(u));
  check('the only Finn page read is the pasted listing', finn.length >= 1 && finn.every((u) => u.includes(live)), finn.join(', '));
  check('nothing else left the computer apart from Finn images', ours.every((u) => u.startsWith('https://www.finn.no/') || u.startsWith('https://images.finncdn.no/')), ours.filter((u) => !u.includes('finn')).join(', '));
  check('the refused link was never fetched', ![...uris].some((u) => u.includes('example.com')));
  console.log(`      hosts Firefox contacted: ${[...new Set([...uris].map((u) => new URL(u).host))].sort().join(', ')}`);
  for (const f of files) rmSync(resolve(log, '..', f), { force: true });
} else console.log('SKIP  network log (run with MOZ_LOG=nsHttp:3,sync MOZ_LOG_FILE=…)');
rmSync(downloads, { recursive: true, force: true });
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
