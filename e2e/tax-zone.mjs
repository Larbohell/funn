// Rentefradrag by place (src/lib/taxZone.ts): 18,5 % for a home in Finnmark or
// the seven Nord-Troms kommuner, 22 % elsewhere. PRODUCTION build, live
// finn.no, real clicks: the panel's "etter rentefradrag" hover and its
// explanation, the search card's monthly figure, and Compare, for an Alta home
// next to an Oslo home, in nb and en.
//   npm run build && node e2e/tax-zone.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 1000 },
  locale: 'nb-NO',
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
const setSettings = (s) => sw.evaluate(async (s) => { const r = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...r.settings, ...s } }); }, s);
async function go(url, wait = 3000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(wait);
  for (const f of page.frames()) { const b = f.locator('button:has-text("Godta alle")'); if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; } }
  await page.waitForTimeout(800);
}
const norm = (s) => (s ?? '').replace(/[\s  ]+/g, ' ');

await sw.evaluate(() => chrome.storage.local.set({
  settings: { locale: 'nb', aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true, equity: 1_500_000, equityGiven: true, ledgerOpen: true },
  offers: { amount: 0, offers: [{ id: 'o1', bank: 'Testbanken', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'o1' },
}));

/** First home for sale on a search whose card place is `place`. */
async function firstHome(url, place) {
  await go(url, 4000);
  return page.evaluate((place) => {
    for (const a of document.querySelectorAll('article a[href*="/realestate/homes/ad.html?finnkode="]')) {
      const art = a.closest('article');
      if (!place || art.innerText.includes(`, ${place}`)) return a.getAttribute('href').match(/finnkode=(\d+)/)[1];
    }
    return undefined;
  }, place);
}
const altaId = await firstHome('https://www.finn.no/realestate/homes/search.html?q=Alta', 'Alta');
check('an Alta home on the search', !!altaId, altaId);
// The Alta card: a monthly figure as usual (the rate only changes the after-tax figure).
if (altaId) {
  const host = `article:has(a[href*="finnkode=${altaId}"]) > [data-boligbok="card"]`;
  const cost = await ui.loc('.bb-card-cost', { host }).innerText().catch(() => '');
  check('Alta card shows its monthly cost', /kr/.test(cost), norm(cost));
}
const osloId = await firstHome('https://www.finn.no/realestate/homes/search.html?location=0.20061', 'Oslo');
check('an Oslo home on the search', !!osloId, osloId);

/** Panel figures for one home: the after-tax hover and the explanation. */
async function panel(id) {
  await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, 4000);
  await until(async () => (await ui.loc('.bb-panel').count()) === 1, 8000);
  const after = ui.loc('.bb-panel .bb-tip-dotted', { hasText: 'rentefradrag' });
  const tip = norm(await after.getAttribute('data-bb-tip').catch(() => ''));
  const figure = norm(await after.innerText().catch(() => ''));
  await after.hover().catch(() => {});
  const shown = norm(await until(async () => ui.loc('.bb-tip.is-on', { host: '[data-boligbok="tips"]' }).innerText(), 3000));
  await ui.loc('.bb-panel button.bb-whatis', { hasText: 'Etter rentefradrag' }).click().catch(() => {});
  const why = norm(await until(async () => ui.loc('.bb-panel #bb-x-afterTax').innerText(), 3000));
  // Save it, with a real click, for Compare.
  await ui.loc('.bb-panel .bb-tagpick .bb-mark', { hasText: 'Kanskje' }).click().catch(() => {});
  await until(async () => !!(await store())[`listing:${id}`], 3000);
  return { tip, figure, shown, why };
}

if (altaId && osloId) {
  const alta = await panel(altaId);
  check('Alta panel: hover note says 18,5 %', alta.tip.includes('18,5 %') && !alta.tip.includes('22 %'), alta.tip);
  check('Alta panel: the note on screen says 18,5 %', alta.shown.includes('18,5 %'), alta.shown.slice(0, 160));
  check('Alta panel: explanation works the deduction out at 18,5 %', alta.why.includes('18,5 % av'), alta.why.slice(-200));
  const oslo = await panel(osloId);
  check('Oslo panel: hover note says 22 %', oslo.tip.includes('22 %') && !oslo.tip.includes('18,5 %'), oslo.tip);
  check('Oslo panel: explanation works it out at 22 %', oslo.why.includes('22 % av'), oslo.why.slice(-200));
  const st = await store();
  check('Alta home: kommune from the matrikkel is in Finnmark', st[`listing:${altaId}`]?.facts?.matrikkel?.[0]?.startsWith('56'), JSON.stringify(st[`listing:${altaId}`]?.facts?.matrikkel));

  // Compare: the after-tax row matches the panels.
  await page.goto(`chrome-extension://${extId}/dashboard.html#compare=${altaId},${osloId}`);
  await page.waitForTimeout(1200);
  const row = await page.locator('.bb-cmp tbody tr', { hasText: 'Etter rentefradrag' }).first().locator('td').allInnerTexts().catch(() => []);
  const num = (s) => Number(norm(s).replace(/[^\d]/g, ''));
  const panelNum = (s) => num(s.match(/[\d\s ]+kr/)?.[0] ?? '');
  check('Compare: Alta after-tax figure matches its panel', row.length >= 2 && num(row[0]) === panelNum(alta.figure), `${norm(row[0])} vs ${alta.figure}`);
  check('Compare: Oslo after-tax figure matches its panel', row.length >= 2 && num(row[1]) === panelNum(oslo.figure), `${norm(row[1])} vs ${oslo.figure}`);

  // English: the rate is written 18.5 %.
  await setSettings({ locale: 'en' });
  await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${altaId}`, 4000);
  const enTip = norm(await ui.loc('.bb-panel .bb-tip-dotted', { hasText: 'interest deduction' }).getAttribute('data-bb-tip').catch(() => ''));
  check('en: Alta hover note says 18.5 %', enTip.includes('18.5 %'), enTip);
}

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
