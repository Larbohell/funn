// Relisted homes in a real Firefox, on the STORE build, against live finn.no:
// a match by matrikkel shows in the panel and is remembered for search cards,
// an earlier home saved without IDs gets them from its own Finn page (and
// another home's IDs never match), and a card shows only confirmed matches.
// Same idea as e2e/relist-costs.mjs: a relisting can't be waited for, so we
// make one by moving a followed home to a lower, made-up finnkode.
//   npx wxt build -b firefox && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-relist.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000003', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
/** Runs fn on the extension page (where `browser` is), then comes back. */
async function inBook(fn, ...a) {
  const back = await driver.getCurrentUrl();
  if (!back.startsWith(D)) { await driver.get(D); await sleep(500); }
  const r = await exec(fn, ...a);
  return r;
}
const store = () => inBook(() => browser.storage.local.get(null));
async function dismiss() {
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {}
    await driver.switchTo().defaultContent();
  }
}
async function go(url, wait = 4000) { await driver.get(url); await sleep(wait); await dismiss(); }
async function panel() { const h = await driver.findElements(By.css('[data-boligbok="panel"]')); return h.length ? h[0].getShadowRoot() : undefined; }
async function count(root, sel) { return root ? (await root.findElements(By.css(sel))).length : -1; }
async function until(fn, ms) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => undefined); if (v || Date.now() > end) return v; await sleep(300); } }

try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles();
  for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(hs[0]);
  await inBook(() => browser.storage.local.set({ settings: { guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true, aim: 'buy', locale: 'nb' } }));

  await go('https://www.finn.no/realestate/homes/search.html');
  const hrefs = await driver.executeScript('return [...document.querySelectorAll("article a[href*=\\"/realestate/homes/ad.html?finnkode=\\"]")].map((a) => a.getAttribute("href"))');
  const codes = [...new Set(hrefs.map((h) => h.match(/finnkode=(\d+)/)?.[1]).filter(Boolean))];
  const plainId = codes[3];
  const neighbourId = codes.find((x) => Number(x) < Number(plainId));
  check('search page gives listings to work with', !!plainId && !!neighbourId, codes.slice(0, 6).join(','));
  const plainUrl = `https://www.finn.no/realestate/homes/ad.html?finnkode=${plainId}`;

  // Follow the home with a real click on a tag.
  await go(plainUrl, 5000);
  let P = await panel();
  for (const b of P ? await P.findElements(By.css('.bb-tagpick .bb-mark')) : []) if ((await b.getText()).includes('Kanskje')) { await b.click(); break; }
  await sleep(1200);
  const followed = (await store())[`listing:${plainId}`];
  check('the home joins the book, with its matrikkel', followed?.facts?.matrikkel?.length > 0, JSON.stringify(followed?.facts?.matrikkel));

  // Earlier listing of the same home.
  const FAKE = String(Number(plainId) - 2_000_000);
  const earlier = { ...followed, id: FAKE, url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${FAKE}`, facts: { ...followed.facts, status: 'inactive', askingPrice: (followed.facts.askingPrice ?? 4e6) + 200000 }, note: 'Fin planløsning, men mørk stue.', rejected: { at: Date.now() - 864e5 * 60, reason: 'Lite lys' }, addedAt: Date.now() - 864e5 * 70, changes: [] };
  await inBook((plain, fake, e) => browser.storage.local.remove(`listing:${plain}`).then(() => browser.storage.local.set({ [`listing:${fake}`]: e })), plainId, FAKE, earlier);
  await go(plainUrl, 5000);
  P = await panel();
  check('panel says you have seen it before', await until(async () => (await count(await panel(), '.bb-relist-title')) === 1, 6000));
  const relistText = P ? await (await P.findElement(By.css('.bb-relist'))).getText().catch(() => '') : '';
  check('it names the earlier note and the lower price', relistText.includes('Fin planløsning') && /lavere/.test(relistText), relistText.replace(/\n/g, ' | '));
  check('the match is remembered for search cards', (await store()).relistConfirmed?.[plainId] === FAKE);

  // Another home at the same address with its own matrikkel: never a match.
  await inBook((fake, e) => browser.storage.local.set({ [`listing:${fake}`]: { ...e, facts: { ...e.facts, matrikkel: e.facts.matrikkel.map((k) => `${k.replace(/;[as]=\d+/, '')};s=9999`), caseNumber: undefined } } }).then(() => browser.storage.local.remove(['relistConfirmed'])), FAKE, earlier);
  await go(plainUrl, 5000);
  check('another matrikkel unit at the same address is not matched', (await count(await panel(), '.bb-relist')) === 0);

  // Saved before IDs were kept, with a real page: IDs are read from it and kept.
  await inBook((fake, nb, e) => browser.storage.local.remove([`listing:${fake}`, 'relistLookup', 'relistConfirmed']).then(() => browser.storage.local.set({ [`listing:${nb}`]: { ...e, id: nb, url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${nb}`, facts: { ...e.facts, matrikkel: undefined, caseNumber: undefined } } })), FAKE, neighbourId, earlier);
  await go(plainUrl, 3000);
  await sleep(12000); // the read starts once the panel has settled
  const st = await store();
  check('an earlier home saved without IDs gets them from its own page', st[`listing:${neighbourId}`]?.facts?.matrikkel?.length > 0, JSON.stringify(st[`listing:${neighbourId}`]?.facts?.matrikkel));
  check('and with another home\'s IDs it is not matched', !st.relistConfirmed?.[plainId]);

  // Search cards: only confirmed matches.
  await inBook((nb, fake, e) => browser.storage.local.remove([`listing:${nb}`, 'relistConfirmed', 'relistDismissed']).then(() => browser.storage.local.set({ [`listing:${fake}`]: e })), neighbourId, FAKE, earlier);
  await go('https://www.finn.no/realestate/homes/search.html', 5000);
  const cardLine = async () => {
    const host = await driver.findElements(By.css(`article:has(a[href*="finnkode=${plainId}"]) > [data-boligbok="card"]`));
    if (!host.length) return undefined;
    return (await (await host[0].getShadowRoot()).findElements(By.css('.bb-card-relist'))).length;
  };
  const before = await cardLine();
  if (before === undefined) console.log(`skip card checks: ${plainId} not on the first search page any more`);
  else {
    check('card: an unconfirmed match shows nothing', before === 0, String(before));
    await inBook((plain, fake) => browser.storage.local.set({ relistConfirmed: { [plain]: fake } }), plainId, FAKE);
    await go('https://www.finn.no/realestate/homes/search.html', 5000);
    check('card: a confirmed match is marked', (await until(async () => (await cardLine()) === 1, 5000)) === true);
  }
} catch (e) {
  check('run', false, String(e).slice(0, 300));
} finally {
  await driver.quit();
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
