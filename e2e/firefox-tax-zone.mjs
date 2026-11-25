// Rentefradrag by place in a real Firefox, STORE build, live finn.no (Firefox
// side of e2e/tax-zone.mjs): an Alta home's panel says 18,5 % in its hover
// note and explanation, an Oslo home's says 22 %, and Compare shows the same
// after-tax figures as the panels.
//   npx wxt build -b firefox && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-tax-zone.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000005', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 1000 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
const norm = (s) => (s ?? '').replace(/[\s  ]+/g, ' ');
async function dismiss() {
  for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) {
    try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {}
    await driver.switchTo().defaultContent();
  }
}
async function go(url, wait = 4000) { await driver.get(url); await sleep(wait); await dismiss(); }
async function firstHome(url, place) {
  await go(url);
  return driver.executeScript((place) => {
    for (const a of document.querySelectorAll('article a[href*="/realestate/homes/ad.html?finnkode="]')) if (a.closest('article').innerText.includes(`, ${place}`)) return a.getAttribute('href').match(/finnkode=(\d+)/)[1];
    return null;
  }, place);
}
async function panel(id) {
  await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, 5000);
  const host = (await driver.findElements(By.css('[data-boligbok="panel"]')))[0];
  const root = await host.getShadowRoot();
  let tip = '', figure = '';
  for (const e of await root.findElements(By.css('.bb-panel .bb-tip-dotted'))) {
    const t = await e.getText();
    if (t.includes('rentefradrag')) { tip = norm(await e.getAttribute('data-bb-tip')); figure = norm(t); break; }
  }
  let why = '';
  // The ledger's Rentefradrag row says the rate.
  const notes = await root.findElements(By.css('.bb-panel .bb-ledger'));
  if (notes.length) why = norm(await notes[0].getText());
  for (const m of await root.findElements(By.css('.bb-panel .bb-tagpick .bb-mark'))) if ((await m.getText()).includes('Kanskje')) { await m.click(); await sleep(800); break; }
  return { tip, figure, why };
}

try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles();
  for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(hs[0]);
  await driver.get(D); await sleep(500);
  await exec(() => browser.storage.local.set({
    settings: { locale: 'nb', aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true, equity: 1500000, equityGiven: true, ledgerOpen: true },
    offers: { amount: 0, offers: [{ id: 'o1', bank: 'Testbanken', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'o1' },
  }));
  const altaId = await firstHome('https://www.finn.no/realestate/homes/search.html?q=Alta', 'Alta');
  const osloId = await firstHome('https://www.finn.no/realestate/homes/search.html?location=0.20061', 'Oslo');
  check('an Alta and an Oslo home on the searches', !!altaId && !!osloId, `${altaId} / ${osloId}`);
  const alta = await panel(altaId);
  check('Alta panel: hover note says 18,5 %', alta.tip.includes('18,5 %') && !alta.tip.includes('22 %'), alta.tip);
  check('Alta panel: ledger Rentefradrag row says 18,5 %', alta.why.includes('Du får 18,5 % skattefradrag'), alta.why.slice(0, 300));
  const oslo = await panel(osloId);
  check('Oslo panel: hover note says 22 %', oslo.tip.includes('22 %') && !oslo.tip.includes('18,5 %'), oslo.tip);
  check('Oslo panel: ledger Rentefradrag row says 22 %', oslo.why.includes('Du får 22 % skattefradrag'), oslo.why.slice(0, 300));
  await driver.get(`${D}#compare=${altaId},${osloId}`); await sleep(1500);
  let row = [];
  for (const tr of await driver.findElements(By.css('.bb-cmp tbody tr'))) if ((await tr.getText()).includes('Etter rentefradrag')) { row = await Promise.all((await tr.findElements(By.css('td'))).map((td) => td.getText())); break; }
  const num = (s) => Number(norm(s).replace(/[^\d]/g, ''));
  const pn = (s) => num(s.match(/[\d\s]+kr/)?.[0] ?? '');
  check('Compare matches the panels', row.length >= 2 && num(row[0]) === pn(alta.figure) && num(row[1]) === pn(oslo.figure), `${row.slice(0, 2).map(norm).join(' / ')} vs ${alta.figure} / ${oslo.figure}`);

  // The month, once take-home pay is known: one small line in the panel that a real click
  // unfolds and that stays unfolded on the next home; Compare keeps only Igjen and the rate row.
  await driver.get(D); await sleep(400);
  await exec(() => browser.storage.local.get('settings').then(({ settings }) => browser.storage.local.set({ settings: { ...settings, incomeMonthly: 55000, leftMonthly: 22000, monthOpen: false } })));
  const month = async (id, click) => {
    await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, 5000);
    const root = await (await driver.findElements(By.css('[data-boligbok="panel"]')))[0].getShadowRoot();
    const toggle = (await root.findElements(By.css('.bb-panel .bb-month-toggle')))[0];
    const line = toggle ? norm(await toggle.getText()) : '';
    const before = (await root.findElements(By.css('.bb-panel .bb-month-rows'))).length;
    if (click && toggle) { await toggle.click(); await sleep(500); }
    const rows = norm(await ((await root.findElements(By.css('.bb-panel .bb-month-more')))[0]?.getText() ?? ''));
    return { line, before, rows };
  };
  const am = await month(altaId, true);
  check('panel: folded line "kr igjen av lønna"', /kr igjen av lønna/.test(am.line) && am.before === 0, am.line);
  check('panel: a click unfolds Bokostnad, Nedbetaling, Igjen til deg', /Bokostnad.*Nedbetaling.*Igjen til deg/.test(am.rows), am.rows);
  const om = await month(osloId, false);
  check('panel: still unfolded on the next home', om.before === 1, String(om.before));
  await driver.get(`${D}#compare=${altaId},${osloId}`); await sleep(1500);
  const cmp = norm(await (await driver.findElements(By.css('.bb-cmp')))[0]?.getText() ?? '');
  check('Compare: Igjen til deg and the rate row, no breakdown or bar', /Igjen til deg.*Igjen om renta stiger 3 poeng/.test(cmp) && !/Bokostnad|Nedbetaling|Måneden din/.test(cmp) && (await driver.findElements(By.css('.bb-cmp .bb-mb'))).length === 0, cmp.slice(0, 300));
} catch (e) {
  check('run', false, String(e).slice(0, 300));
} finally {
  await driver.quit();
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
