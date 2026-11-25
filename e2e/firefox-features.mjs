// The newer features (Finances for two buyers, fit marks, map, travel time
// with Firefox's location consent, photos, cost ledger) in a real Firefox,
// on the STORE build, against live finn.no, Kartverket and Entur.
// Complements e2e/firefox.mjs (the core flows). Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-features.mjs
// Firefox and geckodriver must be on PATH. Behind a TLS-inspecting proxy, give
// Firefox the proxy's CA through firefox/distribution/policies.json
// ({"policies":{"Certificates":{"Install":["/path/ca.pem"]}}}).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, until } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true)
  .setPreference('extensions.webextOptionalPermissionPrompts', false);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
async function dismiss() { for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) { try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {} await driver.switchTo().defaultContent(); } }
try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles(); const main = hs[0];
  for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(main);
  await driver.get(D); await sleep(1000);
  // Cards over the buying limit show only that mark (b408817), so the pay is
  // low enough that homes within reach still leave less than wanted.
  await exec(() => browser.storage.local.set({
    settings: { equity: 800000, incomeMonthly: 30000, leftMonthly: 25000, guideDone: true, twinPhotos: 'two', calendarAsked: true, together: true, ownershipPct: 50, payBy: 'ownership', partner: { name: 'Kari', equity: 300000, incomeMonthly: 35000 } },
    offers: { amount: 0, offers: [{ bank: 'DNB', feeMonthly: 50, id: 'x1', ratePct: 5.2, setupFee: 0, years: 25 }], selected: 'x1' },
  }));
  await driver.get(D + '#money'); await sleep(1200);
  const money = await driver.findElement(By.css('main')).getText();
  check('Finances: buying together totals', money.includes('Egenkapital, sammen') && money.includes('1 100 000'));
  check('Finances: what the bank lends sits with the offers', money.includes('Banken låner dere opptil') && !money.includes('Hva dere kan kjøpe for'));
  check('Finances: Finansportalen link', money.includes('Finansportalen'));
  // Guide reopens
  await driver.findElement(By.xpath('//button[contains(., "steg for steg")]')).click(); await sleep(400);
  check('Finances: walk-through reopens', (await driver.findElements(By.css('.bb-guide'))).length === 1);
  // Search: tag a few, fit marks
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061'); await sleep(4500); await dismiss(); await sleep(1500);
  const bars = await driver.findElements(By.css('[data-boligbok="card"]'));
  let limit = 0, over = 0;
  for (const b of bars) { let r; try { r = await b.getShadowRoot(); } catch { continue; } limit += (await r.findElements(By.css('.bb-card-limit'))).length; over += (await r.findElements(By.css('.bb-card-verdict'))).length; }
  check('search: fit marks for two buyers', limit > 0 && over > 0, `${bars.length} cards, ${limit} over limit, ${over} with less left than wanted`);
  let tagged = 0;
  for (let i = 1; tagged < 2 && i < 10; i++) {
    let r; try { r = await (await driver.findElements(By.css('[data-boligbok="card"]')))[i].getShadowRoot(); await r.findElement(By.css('button[aria-label="Merkelapper"]')); } catch { continue; }
    tagged++;
    await (await r.findElement(By.css('button[aria-label="Merkelapper"]'))).click(); await sleep(400);
    const marks = await r.findElements(By.css('.bb-pop .bb-mark'));
    if (marks.length) await marks[0].click(); else {
      // popover may render in another host
      for (const h of await driver.findElements(By.css('[data-boligbok]'))) { let hr; try { hr = await h.getShadowRoot(); } catch { continue; } const m = await hr.findElements(By.css('.bb-pop .bb-mark')); if (m.length) { await m[0].click(); break; } }
    }
    await sleep(400); await driver.actions().sendKeys('').perform(); await sleep(300);
  }
  let st = await (async () => { await driver.switchTo().newWindow('tab'); await driver.get(D); await sleep(600); const s = await exec(() => browser.storage.local.get(null)); return s; })();
  const homes = Object.values(st).filter((x) => x && x.kind === 'buy');
  check('search: tagged homes saved', homes.length >= 2, homes.length);
  // Book views
  for (const v of ['homes', 'viewings', 'map', 'settings']) { await driver.get(D + '#' + v); await sleep(1500); const t = await driver.findElement(By.css('main')).getText(); check(`book ${v} renders`, t.length > 100 && !/undefined|NaN/.test(t), t.slice(0, 80).replace(/\n/g, ' | ')); }
  await driver.get(D + '#map'); await sleep(3000);
  const tiles = await driver.executeScript(`return [...document.querySelectorAll('img')].filter(i => i.src.includes('kartverket')).map(i => i.complete && i.naturalWidth > 0)`);
  check('map: Kartverket tiles load (CSP ok)', tiles.length > 0 && tiles.every(Boolean), `${tiles.filter(Boolean).length}/${tiles.length}`);
  const pins = await driver.findElements(By.css('.bb-map-dot'));
  check('map: homes have pins', pins.length >= 2, pins.length);
  // Travel opt-in (Firefox data-collection consent auto-granted by pref)
  const on = await driver.findElements(By.xpath('//button[contains(., "Slå på reisetid")]'));
  check('travel: opt-in button', on.length === 1);
  if (on.length) {
    await on[0].click(); await sleep(1500);
    const s2 = await exec(() => browser.storage.local.get('settings'));
    const tr = await exec(() => browser.storage.local.get('travel'));
    check('travel: turned on after Firefox consent', tr.travel?.enabled === true || s2.settings?.travel?.enabled === true, JSON.stringify(tr));
    const perm = await exec(() => browser.permissions.contains({ data_collection: ['locationInfo'] }).catch(e => 'err ' + e));
    check('travel: Firefox location consent held', perm === true, perm);
    await exec(() => browser.storage.local.set({ travel: { enabled: true, places: [{ id: 'p1', label: 'jobb', address: 'Jernbanetorget, Oslo', lat: 59.9114, lng: 10.7494 }] } }));
    await driver.get(D + '#homes'); await sleep(12000);
    const tc = await exec(() => browser.storage.local.get('travelCache'));
    const n = Object.keys(tc.travelCache ?? {}).length;
    check('travel: Entur answers from Firefox', n >= 1, JSON.stringify(tc.travelCache ?? {}).slice(0, 200));
    const hm = await driver.findElement(By.css('main')).getText();
    check('travel: minutes in Homes', /\d+ min/.test(hm), hm.match(/\d+ min/g)?.join(','));
  }
  // Listing panel for two buyers
  await driver.switchTo().window(main);
  const h0 = homes[0];
  await driver.get(h0.url); await sleep(5000); await dismiss(); await sleep(1000);
  const pr = await (await driver.findElement(By.css('[data-boligbok="panel"]'))).getShadowRoot();
  const pt = await (await pr.findElement(By.css('.bb-root'))).getText();
  check('panel: split between the two', /Du [\d\s]+kr · Kari/.test(pt), pt.match(/Du [\d\s]+kr · Kari[^\n]*/)?.[0]);
  check('panel: calendar button', /Legg i kalenderen|kalender/i.test(pt) || !/Neste visning/.test(pt));
  check('panel: photos section', /Bilder/.test(pt));
  for (const b of await pr.findElements(By.css('button, summary'))) { if ((await b.getText()).includes('Slik er det regnet')) { await b.click(); await sleep(400); break; } }
  const pt2 = await (await pr.findElement(By.css('.bb-root'))).getText();
  check('panel ledger: equity for both', pt2.includes('Egenkapital, sammen') && pt2.includes('1 100 000'));
  // photo gallery opens
  const all = []; for (const b of await pr.findElements(By.css('button'))) if ((await b.getText()).includes('Se alle bilder')) all.push(b);
  if (all.length) { await all[0].click(); await sleep(1200); const g = await driver.findElements(By.css('[data-boligbok]')); let open = false; for (const h of g) { let hr; try { hr = await h.getShadowRoot(); } catch { continue; } if ((await hr.findElements(By.css('.bb-gallery, [role="dialog"]'))).length) open = true; } check('photos: gallery opens', open); }
} catch (e) { check('run completed', false, String(e).slice(0, 400)); }
finally { await driver.quit(); }
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
