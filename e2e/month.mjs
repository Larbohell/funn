// The monthly money model on the PRODUCTION build, live finn.no, real clicks:
// search cards (month bar, "X kr til overs", one verdict), the listing panel's
// month block and ledger, Økonomi's "Ønsker å ha til overs" / "Villig til å bruke på boligen" pair,
// Compare's month rows and the Igjen column in Boliger. Screenshots to $SHOTS.
//   npm run build && node e2e/month.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const SHOTS = process.env.SHOTS;
const ctx = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 1000 }, locale: 'nb-NO',
});
await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ui = await closedUI(page);
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!ok) failed++; };
const until = async (f, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await f().catch(() => undefined); if (v || Date.now() > end) return v; await page.waitForTimeout(150); } };
const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const shot = (n, opts = {}) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png`, ...opts });
async function go(url, wait = 3000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(wait);
  for (const f of page.frames()) { const b = f.locator('button:has-text("Godta alle")'); if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; } }
  await page.waitForTimeout(800);
}
const norm = (s) => (s ?? '').replace(/[\s  ]+/g, ' ');
const CARD = '[data-boligbok="card"]';

await sw.evaluate(() => chrome.storage.local.set({
  settings: { locale: 'nb', aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true,
    equity: 1_500_000, equityGiven: true, ledgerOpen: true, incomeMonthly: 55_000, leftMonthly: 22_000 },
  offers: { amount: 6_000_000, offers: [{ id: 'o1', bank: 'Testbanken', ratePct: 5.24, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'o1' },
}));

// Search cards.
await go('https://www.finn.no/realestate/homes/search.html?location=0.20061', 4000);
await until(async () => (await ui.loc('.bb-card-month', { host: CARD }).count()) > 0, 8000);
const n = await ui.loc('.bb-card-month', { host: CARD }).count().catch(() => 0);
check('cards show the month bar', n > 0, `${n}`);
const left = norm(await ui.loc('.bb-card-month', { host: CARD }).innerText().catch(() => ''));
check('card says "kr til overs" or "for lite"', /kr til overs|for lite/.test(left), left);
const verdicts = await ui.loc('.bb-card-verdict', { host: CARD }).count().catch(() => 0);
const limits = await ui.loc('.bb-card-limit, .bb-card-over-limit', { host: CARD }).count().catch(() => 0);
console.log(`     verdict lines: ${verdicts}, limit marks: ${limits}`);
await page.evaluate(() => window.scrollTo(0, 600));
await page.waitForTimeout(800);
await shot('cards');
await ui.loc('.bb-card-month', { host: CARD }).hover().catch(() => {});
await page.waitForTimeout(600);
const tip = norm(await until(async () => ui.loc('.bb-tip.is-on', { host: '[data-boligbok="tips"]' }).innerText(), 3000));
check('card month tip: Utbetalt lønn, Lånet, (Felleskostnader when any), Til overs; no split, no rate-rise line', /Utbetalt lønn.*Lånet, etter rentefradrag.*Til overs/.test(tip) && !/Bokostnad|Nedbetaling|Stiger renta/.test(tip), tip.slice(0, 200));
await shot('card-tip');
const id = await page.evaluate(() => document.querySelector('article a[href*="finnkode="]')?.getAttribute('href').match(/finnkode=(\d+)/)?.[1]);
// Card and quick look side by side must show the same numbers once the page is read.
const OVER = '[data-boligbok="overlay"]';
let agree = 0, tried = 0, mismatch = '';
for (const i of [1, 2, 3, 4]) {
  await ui.loc('[data-bb-peek-btn]', { host: CARD, hostIndex: i }).click().catch(() => {});
  // Wait for the page read to land (the panel first counts with the card's facts too).
  if (!(await until(async () => ui.loc('.bb-panel--peek .bb-month-toggle', { host: OVER }).innerText(), 8000))) { await page.keyboard.press('Escape'); continue; }
  await page.waitForTimeout(3000);
  const line = norm(await ui.loc('.bb-panel--peek .bb-month-toggle', { host: OVER }).innerText().catch(() => ''));
  const cardLeft = norm(await ui.loc('.bb-card-left', { host: CARD, hostIndex: i }).innerText().catch(() => ''));
  const num = (t) => Number((t.match(/\d[\d ]*/)?.[0] ?? '').replace(/\s/g, ''));
  tried++;
  // The card rounds to 100 kr, the panel to 10 kr.
  if (Math.abs(num(cardLeft) - num(line)) < 100) agree++; else mismatch += ` [${cardLeft} vs ${line}]`;
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}
check('card and open quick look agree on what is left over', tried > 0 && agree === tried, `${agree}/${tried}${mismatch}`);

const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('article a[href*="/realestate/homes/ad.html?finnkode="]')].map((a) => a.getAttribute('href').match(/finnkode=(\d+)/)?.[1]).filter(Boolean))]);
const saved = [];

// Panel: the first two homes that have a price.
for (const fid of ids) {
  if (saved.length === 2) break;
  await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${fid}`, 4000);
  await until(async () => (await ui.loc('.bb-panel').count()) === 1, 8000);
  const line = norm(await until(async () => ui.loc('.bb-panel .bb-month-toggle').innerText(), 4000));
  if (!line) continue;
  saved.push(fid);
  if (saved.length === 1) {
    await shot('panel-folded');
    check('panel: one small line, "kr til overs av lønna", folded at first', /kr til overs av lønna|kr mer enn lønna/.test(line) && (await ui.loc('.bb-panel .bb-month-rows').count()) === 0, line);
    await ui.loc('.bb-panel .bb-month-toggle').click();
  }
  const block = norm(await until(async () => ui.loc('.bb-panel .bb-month-more').innerText(), 3000));
  check('panel: unfolded, and stays so on the next home', !!block && (await store()).settings.monthOpen === true);
  check('panel month block: Bokostnad, Nedbetaling, Til overs', /Bokostnad.*Nedbetaling.*Til overs/.test(block), block.slice(0, 220));
  check('no insurance or "får igjen" or "vil ha"', !/forsikring|får igjen|vil ha /i.test(block), '');
  await shot(`panel-${fid}`, { fullPage: false });
  const ledger = norm(await ui.loc('.bb-panel .bb-ledger').innerText().catch(() => ''));
  check('ledger order Renter, Termingebyr, Rentefradrag, Felleskostnader', /Renter.*Termingebyr.*Rentefradrag.*Felleskostnader/.test(ledger), ledger.slice(0, 300));
  await ui.loc('.bb-panel .bb-tagpick .bb-mark', { hasText: 'Kanskje' }).click().catch(() => {});
  await until(async () => !!(await store())[`listing:${fid}`], 3000);
  // Full-height shot of the panel area.
  await ui.loc('.bb-panel .bb-ledger').scrollIntoView?.().catch?.(() => {});
}

// Økonomi.
await page.goto(`chrome-extension://${extId}/dashboard.html#money`);
await page.waitForTimeout(1200);
const pair = norm(await page.locator('.bb-money-pair').innerText().catch(() => ''));
check('Økonomi pair: Ønsker å ha til overs + Villig til å bruke på boligen', /Ønsker å ha til overs.*Villig til å bruke på boligen.*til lånet/.test(pair), pair.slice(0, 220));
await shot('okonomi', { fullPage: true });
// Change "Ønsker å ha til overs" with a real click and typing.
async function typeInto(label, digits) {
  await page.locator(`.bb-money-pair button.bb-editable[data-bb-label="${label}"]`).first().click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(digits);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
}
await typeInto('Ønsker å ha til overs', '25000');
const s1 = (await store()).settings;
check('typing 25 000 in "Ønsker å ha til overs" saves it', s1.leftMonthly === 25000, `${s1.leftMonthly}`);
const til = norm(await page.locator('.bb-money-pair button.bb-editable[data-bb-label="Villig til å bruke på boligen"]').innerText().catch(() => ''));
check('"Villig til å bruke på boligen" follows: 30 000', til.includes('30 000'), til);
await typeInto('Villig til å bruke på boligen', '35000');
const s2 = (await store()).settings;
check('typing 35 000 in "Villig til å bruke på boligen" leaves 20 000 to keep', s2.leftMonthly === 20000, `${s2.leftMonthly}`);

// Compare and Boliger.
await page.goto(`chrome-extension://${extId}/dashboard.html#compare=${saved.join(',')}`);
await page.waitForTimeout(1200);
const cmp = norm(await page.locator('.bb-cmp').innerText().catch(() => ''));
check('Compare: Til overs and the rate row, no breakdown', /Til overs.*Til overs om renta stiger 3 poeng/.test(cmp) && !/Bokostnad|Nedbetaling|Måneden din/.test(cmp), cmp.slice(0, 300));
await shot('compare', { fullPage: true });
await page.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await page.waitForTimeout(1200);
const head = norm(await page.locator('thead').first().innerText().catch(() => ''));
check('Boliger: Til overs column', /Til overs/.test(head), head);
await shot('homes');

// Renting.
await sw.evaluate(async () => { const r = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...r.settings, aim: 'rent', incomeMonthly: 38000, leftMonthly: 20000 } }); });
await go('https://www.finn.no/realestate/lettings/search.html?location=0.20061', 4000);
await until(async () => (await ui.loc('.bb-card-month', { host: CARD }).count()) > 0, 8000);
const rleft = norm(await ui.loc('.bb-card-month', { host: CARD }).innerText().catch(() => ''));
check('rent card: "kr til overs"', /kr til overs|for lite/.test(rleft), rleft);
await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(600);
await shot('rent-cards');
const rid = await page.evaluate(() => document.querySelector('article a[href*="finnkode="]')?.getAttribute('href').match(/finnkode=(\d+)/)?.[1]);
await go(`https://www.finn.no/realestate/lettings/ad.html?finnkode=${rid}`, 4000);
const rblock = norm(await until(async () => ui.loc('.bb-panel .bb-month').innerText(), 6000));
check('rent panel: unfolded as left last time', /til overs av lønna|mer enn lønna/.test(rblock) && /Husleie/.test(rblock), rblock.slice(0, 160));
check('rent panel: Husleie and Til overs', /Husleie.*Til overs/.test(rblock), rblock.slice(0, 200));
await shot('rent-panel');

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
