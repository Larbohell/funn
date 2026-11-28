// The search overlay (quick look, browsing with keys, fit line, compare tray)
// in a real Firefox, on the STORE build, against live finn.no, with real
// clicks and key presses. Locally:
//   npx wxt build -b firefox && npm i --no-save selenium-webdriver@4 \
//     && MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 node e2e/firefox-overlay.mjs
// Firefox and geckodriver must be on PATH (see e2e/firefox-features.mjs).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const req = createRequire(import.meta.url);
const { Builder, By, Key } = req('selenium-webdriver');
const firefox = req('selenium-webdriver/firefox');
const ext = resolve(process.env.EXT ?? '.output/firefox-mv3');
const UUID = '0b011b0c-0000-4000-8000-000000000001', D = `moz-extension://${UUID}/dashboard.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + String(d).slice(0, 300) : ''}`); };
const opts = new firefox.Options().addArguments('-headless').windowSize({ width: 1440, height: 900 })
  .setPreference('extensions.webextensions.uuids', JSON.stringify({ 'boligbok@boligbok.app': UUID }))
  .setPreference('intl.accept_languages', 'nb-NO, nb, no, en').setPreference('intl.locale.requested', 'nb-NO,en-US')
  .setPreference('extensions.originControls.grantByDefault', true);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).build();
const exec = (fn, ...a) => driver.executeAsyncScript(`const done = arguments[arguments.length-1]; Promise.resolve((${fn})(...Array.from(arguments).slice(0,-1))).then(done, e => done({error:String(e)}));`, ...a);
async function dismiss() { for (const f of await driver.findElements(By.css('iframe[id^="sp_message_iframe"]'))) { try { await driver.switchTo().frame(f); const b = await driver.findElements(By.xpath('//button[contains(., "Godta alle")]')); if (b.length) { await b[0].click(); await sleep(600); } } catch {} await driver.switchTo().defaultContent(); } }
const press = async (k) => { await driver.actions().sendKeys(k).perform(); await sleep(450); };
/** Elements matching `sel` inside our shadow roots (closed in the store build; WebDriver can still reach them). */
async function ours(sel, host = '[data-boligbok]') {
  const out = [];
  for (const h of await driver.findElements(By.css(host))) { let r; try { r = await h.getShadowRoot(); } catch { continue; } out.push(...(await r.findElements(By.css(sel)))); }
  return out;
}
const card = async (i) => (await (await driver.findElements(By.css('[data-boligbok="card"]')))[i].getShadowRoot());
const rect = (el) => driver.executeScript('const r = arguments[0].getBoundingClientRect(); return getComputedStyle(arguments[0]).visibility === "hidden" ? null : [r.left, r.top, r.right, r.bottom];', el);
const adsHit = (r) => driver.executeScript(`const b = arguments[0]; return [...document.querySelectorAll('advt-component, iframe[id^="google_ads_iframe"]')].filter(e => !e.closest('.banners__sticky-container, .banners__skyscraper')).map(e => e.getBoundingClientRect()).filter(a => a.width > 20 && a.height > 20 && a.left < b[2] && b[0] < a.right && a.top < b[3] && b[1] < a.bottom).length`, r);
const kbdId = () => driver.executeScript(`return document.querySelector('article[data-bb-kbd] a.sf-search-ad-link')?.id ?? null`);
const peekId = () => driver.executeScript(`return document.querySelector('article[data-bb-peek] a.sf-search-ad-link')?.id ?? null`);
const listBox = () => driver.executeScript(`const r = document.querySelector('.sf-result-list').getBoundingClientRect(); return Math.round(r.left) + '/' + Math.round(r.width)`);
let main, book;
async function store() { await driver.switchTo().window(book); const s = await exec(() => browser.storage.local.get(null)); await driver.switchTo().window(main); return s; }
try {
  await driver.installAddon(ext, true); await sleep(2500);
  const hs = await driver.getAllWindowHandles(); main = hs[0];
  for (const h of hs.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
  await driver.switchTo().window(main);
  await driver.switchTo().newWindow('tab'); book = await driver.getWindowHandle();
  await driver.get(D); await sleep(800);
  await exec(() => browser.storage.local.set({
    settings: { equity: 1200000, incomeMonthly: 60000, leftMonthly: 20000, guideDone: true, twinPhotos: 'two', calendarAsked: true },
    offers: { amount: 0, offers: [{ bank: 'DNB', feeMonthly: 50, id: 'x1', ratePct: 5.2, setupFee: 0, years: 25 }], selected: 'x1' },
  }));
  await driver.switchTo().window(main);
  await driver.get('https://www.finn.no/realestate/homes/search.html?location=0.20061'); await sleep(4500); await dismiss(); await sleep(2500);


  // Quick look, opened with a real click, at the top of the page (Finn's banner ad is there).
  await driver.executeScript('scrollTo(0, 0)'); await sleep(600);
  const keysCard = (await ours('.bb-keys'))[0];
  check('key card shows from the start, right of the results', !!keysCard && (await rect(keysCard))[0] >= (await listBox()).split('/').reduce((a, b) => Number(a) + Number(b), 0));
  const list0 = await listBox();
  await (await (await card(1)).findElement(By.css('[data-bb-peek-btn]'))).click(); await sleep(1500);
  let panel = (await ours('.bb-panel--peek'))[0];
  check('quick look opens', !!panel);
  check('opening the quick look moves nothing on Finn\'s page', (await listBox()) === list0, `${list0} -> ${await listBox()}`);
  const pr = panel && (await rect(panel));
  check('quick look keeps clear of Finn ads at the top of the page', pr && (await adsHit(pr)) === 0, JSON.stringify(pr));
  const first = await peekId();
  await driver.executeScript('arguments[0].dataset.e2eMark = "1"', panel);
  await press(Key.ARROW_DOWN);
  check('Down moves the quick look on', (await peekId()) && (await peekId()) !== first, `${first} -> ${await peekId()}`);
  check('the panel stays open while moving (no close and reopen)', (await driver.executeScript('return arguments[0].dataset.e2eMark', (await ours('.bb-panel--peek'))[0])) === '1');
  await press(Key.ESCAPE);
  check('Esc closes the quick look', (await ours('.bb-panel--peek')).length === 0);
  check('closing moves nothing either', (await listBox()) === list0);
  // Focus is still on the home; Esc again stops browsing.
  await press(Key.ESCAPE);

  // A click on a card button, then J and Space: Space must open the quick look, not press that button again.
  await driver.executeScript('scrollTo(0, 0)'); await sleep(600);
  await (await (await card(2)).findElement(By.css('button[aria-label="Lagre"]'))).click(); await sleep(900);
  const savedBefore = Object.keys(await store()).filter((k) => k.startsWith('listing:')).length;
  await press(Key.ARROW_DOWN); await press(' '); await sleep(600);
  check('after clicking Lagre, Down then Space opens the quick look', (await ours('.bb-panel--peek')).length === 1);
  check('…and does not unsave the home clicked before', Object.keys(await store()).filter((k) => k.startsWith('listing:')).length === savedBefore, savedBefore);
  // Esc with a tag menu open closes only the menu.
  const id = await kbdId();
  const slot = (await driver.findElements(By.css('[data-boligbok="card"]')));
  let tagBtn;
  for (const h of slot) { const r = await h.getShadowRoot(); const art = await driver.executeScript('return arguments[0].closest("article")?.querySelector("a.sf-search-ad-link")?.id', h); if (art === id) { tagBtn = await r.findElement(By.css('button[aria-label="Merkelapper"]')); break; } }
  if (tagBtn) { await tagBtn.click(); await sleep(500); }
  check('tag menu opens', (await ours('.bb-pop')).length === 1);
  await press(Key.ESCAPE);
  check('Esc closes only the tag menu', (await ours('.bb-pop')).length === 0 && (await ours('.bb-panel--peek')).length === 1);
  await press(Key.ESCAPE);
  check('next Esc closes the quick look', (await ours('.bb-panel--peek')).length === 0);

  // Keys
  await press(Key.ARROW_DOWN);
  check('key card counts the homes you looked at', /Du har sett/.test(await (await ours('.bb-keys'))[0].getText()));
  await press('?');
  check('? folds the key card to a tab', (await ours('.bb-keys')).length === 0 && (await ours('.bb-keys-tab')).length === 1);
  await press('?');
  const a = await kbdId();
  const wasSaved = !!(await store())[`listing:${a}`];
  await press('l'); await sleep(500);
  check('L saves or unsaves', !!(await store())[`listing:${a}`] === !wasSaved, `was ${wasSaved}`);
  if (wasSaved) await press('l');
  await press('1'); await sleep(500);
  check('1 sets the first tag', (await store())[`listing:${a}`]?.tags?.includes('strong'));
  await press('x'); await sleep(600);
  check('X rules out and moves on', (await store())[`listing:${a}`]?.rejected && (await kbdId()) !== a);
  await press('z'); await sleep(600);
  check('Z undoes', !(await store())[`listing:${a}`]?.rejected);

  // Compare tray
  await press('c');
  const tray = async () => (await ours('.bb-tray'))[0];
  check('C puts one home in the tray', /Én bolig valgt/.test(await (await tray())?.getText().catch(() => '')));
  let openBtn; for (const b of await ours('.bb-tray button')) if ((await b.getText()).includes('Åpne i oversikten')) openBtn = b;
  check('with one home, Åpne i oversikten waits for a second', openBtn && !(await openBtn.isEnabled()));
  await press(Key.ARROW_DOWN); await press('c');
  check('two homes side by side', /To boliger side om side/.test(await (await tray()).getText()));
  // Three more, skipping cards the keyboard already picked (a click would put them back).
  for (let i = 3, added = 0; added < 3 && i < 20; i++) {
    const btn = await (await card(i)).findElement(By.css('[data-bb-pick-btn]')).catch(() => null);
    if (!btn || (await btn.getAttribute('aria-pressed')) === 'true') continue;
    // Keep the card's buttons clear of the tray at the bottom of the window.
    await driver.executeScript('arguments[0].scrollIntoView({ block: "center" })', (await driver.findElements(By.css('[data-boligbok="card"]')))[i]); await sleep(500);
    await btn.click(); await sleep(400);
    // Finn's lazy images can move the card under the pointer; say so and click again.
    for (let t = 0; t < 3 && (await btn.getAttribute('aria-pressed')) !== 'true'; t++) {
      console.log(`note  card ${i}: click missed, clicking again`);
      await driver.executeScript('arguments[0].scrollIntoView({ block: "center" })', (await driver.findElements(By.css('[data-boligbok="card"]')))[i]); await sleep(800);
      await btn.click(); await sleep(400);
    }
    added++;
  }
  check('five homes side by side', /Fem boliger side om side/.test(await (await tray()).getText()), (await (await tray()).getText()).slice(0, 40));
  // Scroll through the list: the tray must never sit on one of Finn's ads.
  let covered = 0;
  for (let y = 0; y < 9000; y += 200) { await driver.executeScript(`scrollTo(0, ${y})`); await sleep(220); const t = await tray(); const r = t && (await rect(t)); if (r && (await adsHit(r))) covered++; }
  check('tray never covers a Finn ad while scrolling', covered === 0, covered);
  await driver.executeScript('scrollTo(0, 0)'); await sleep(600);
  for (const b of await ours('.bb-tray button')) if ((await b.getText()).includes('Åpne i oversikten')) openBtn = b;
  await openBtn.click(); await sleep(2500);
  // The book reuses the tab that already shows it (ours, opened above).
  await driver.switchTo().window(book);
  const url = await driver.getCurrentUrl();
  const txt = await driver.findElement(By.css('main')).getText();
  check('Compare in the book shows the homes', txt.length > 100, txt.slice(0, 60).replace(/\n/g, ' | '));
  await driver.switchTo().window(main);
  check('Åpne i oversikten opens Compare with five homes', /#compare=(\d+,){4}\d+$/.test(url), url);
  const st = await store();
  check('the five homes are saved', Object.keys(st).filter((k) => k.startsWith('listing:')).length >= 5);
} catch (e) { check('run completed', false, String(e.stack ?? e).slice(0, 500)); }
finally { await driver.quit(); }
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
