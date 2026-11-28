// Regression checks for bugs found in QA (19 Nov 2026), against live finn.no.
// Runs against the production build (closed shadow roots): npm run build && node e2e/regressions.mjs
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { chromium } = req('playwright');
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { adUrl, liveListing } from './live.mjs';
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const out = resolve('e2e/out');
mkdirSync(out, { recursive: true });
async function launch(opts = {}) {
  const ctx = await chromium.launchPersistentContext(opts.dir ?? '', {
    headless: true, channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
    viewport: opts.viewport ?? { width: 1440, height: 900 }, locale: opts.locale ?? 'nb-NO',
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  await new Promise((r) => setTimeout(r, 1200));
  const welcome = ctx.pages().map((p) => p.url()).filter((u) => u.includes('dashboard'));
  for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
  const errors = [];
  ctx.on('page', (p) => watch(p, errors));
  for (const p of ctx.pages()) watch(p, errors);
  return { ctx, sw, extId, errors };
}
function watch(p, errors) {
  p.on('pageerror', (e) => errors.push('pageerror ' + p.url().slice(0, 80) + ': ' + e.message));
  p.on('console', (m) => { const u = m.location()?.url ?? ''; if (m.type() === 'error' && /chrome-extension|boligbok/i.test(u + m.text())) errors.push('console ' + m.text()); });
}
async function dismissCookies(page) {
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle"), button:has-text("Aksepter"), button[title*="Godta"]');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); return; }
  }
}
async function go(page, url, wait = 3000) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(wait);
  await dismissCookies(page);
}
const storage = (page) => page.evaluate(() => chrome.storage.local.get(null));

const { ctx, sw, extId, errors } = await launch();
const page = await ctx.newPage();
const D = `chrome-extension://${extId}/dashboard.html`;
// One-time questions (buy or rent, the Økonomi walk-through, two photos, calendar,
// price watch) are tested in their own scripts; answer them here so they don't cover the page.
await sw.evaluate(() => chrome.storage.local.set({ settings: { aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true } }));
const st = async () => { const p = await ctx.newPage(); await p.goto(D); const s = await p.evaluate(() => chrome.storage.local.get(null)); await p.close(); return s; };
const ui = await closedUI(page);
const bars = { nth: (i) => ui.loc('.bb-card', { host: '[data-boligbok="card"]', hostIndex: i }) };
// 1 strike undo on card leaves no orphan
await go(page, 'https://www.finn.no/realestate/homes/search.html?location=0.20061', 4000);
await page.waitForTimeout(1500);
const id2 = (await page.locator('article').nth(2).locator('a[href*=finnkode]').first().getAttribute('href')).match(/finnkode=(\d+)/)[1];
await bars.nth(2).loc('button[aria-label="Velg bort"]').click(); await page.waitForTimeout(400);
await ui.loc('.bb-toast button').click(); await page.waitForTimeout(400);
console.log('1 orphan after strike-undo?', !!(await st())['listing:' + id2], 'struck attr', await page.locator('article').nth(2).getAttribute('data-bb-struck'));
// 2 planned listing panel + incomplete total
await go(page, adUrl(await liveListing({ section: 'planned', env: 'PLANNED' }), 'planned'), 3500);
const P = ui.loc('.bb-panel');
console.log('2 planned total:', await P.loc('.bb-l-total').evaluate((el) => el.innerText.replace(/\n/g, ' ')));
// 3 editable no-op
const EDIT = await liveListing();
const ORPHAN = await liveListing({ env: 'SECOND', skip: 1 });
await go(page, adUrl(EDIT), 3500);
await P.loc('button.bb-mark', { hasText: 'Kanskje' }).click(); await page.waitForTimeout(300);
// The cost ledger is folded under "Slik er det regnet" since the design pass.
if (!(await P.loc('button.bb-editable[data-bb-label="Pris du regner med"]').count())) { await P.loc('button.bb-disclose').click(); await page.waitForTimeout(300); }
await P.loc('button.bb-editable[data-bb-label="Pris du regner med"]').click(); await page.waitForTimeout(200);
await P.loc('textarea').click(); await page.waitForTimeout(300);
console.log('3 overrides after click-away', JSON.stringify((await st())[`listing:${EDIT}`].overrides));
await P.loc('button.bb-editable[data-bb-label="Pris du regner med"]').click(); await page.waitForTimeout(200);
await page.keyboard.press('Control+A'); await page.keyboard.type('1800000'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
console.log('3 overrides after edit', JSON.stringify((await st())[`listing:${EDIT}`].overrides));
await P.loc('button.bb-editable[data-bb-label="Pris du regner med"]').click(); await page.waitForTimeout(200);
await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
console.log('3 overrides after clearing', JSON.stringify((await st())[`listing:${EDIT}`].overrides));
// 4 panel strike-undo on a home not in book
await go(page, adUrl(ORPHAN), 3500);
await P.loc('button[data-bb-rule-out]').click(); await page.waitForTimeout(200);
await P.loc('button[type=submit]').click(); await page.waitForTimeout(400);
await P.loc('.bb-toast button').click(); await page.waitForTimeout(400);
console.log('4 panel orphan?', !!(await st())[`listing:${ORPHAN}`]);
// 5 dashboard group fallback + compare zeros
await page.goto(D); await page.waitForTimeout(400);
await page.evaluate(async () => {
  const mk = (id, f, extra = {}) => ({ id, kind: 'buy', url: 'https://www.finn.no/' + id, facts: { address: 'Gate ' + id, status: 'active', area: 50, ...f }, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: 1, checkedAt: Date.now(), changes: [], ...extra });
  await chrome.storage.local.set({
    'listing:200001': mk('200001', { askingPrice: 3e6, sharedDebt: 0, sharedCostMonthly: 0 }),
    'listing:200002': mk('200002', { askingPrice: 4e6, sharedDebt: 200000, sharedCostMonthly: 4000 }),
    'listing:200003': mk('200003', {}, { rejected: { at: 1 } }),
  });
});
await page.reload(); await page.waitForTimeout(500);
await page.locator('.bb-groups button').nth(1).click(); await page.waitForTimeout(200);
await page.locator('.bb-table tbody tr').first().locator('button[aria-label="Ta tilbake"]').click(); await page.waitForTimeout(400);
console.log('5 selected tab', (await page.locator('.bb-groups button[aria-selected=true]').innerText()).replace(/\n/g, ' '), 'rows', await page.locator('.bb-table tbody tr').count());
const r200 = page.locator('tr', { hasText: 'Gate 200003' });
console.log('5 incomplete row monthly', await r200.locator('td.bb-monthly').innerText());
await page.goto(D + '#compare=200001,200002,200003'); await page.waitForTimeout(500);
console.log('5 kind tabs on compare', await page.locator('.bb-kind').count());
console.log('5 best marks', await page.$$eval('.bb-cmp tbody tr', (trs) => trs.map((tr) => tr.querySelector('th,td').innerText + ':' + [...tr.querySelectorAll('td')].map((td) => (td.querySelector('.is-best, [data-best], .bb-best') || td.className.includes('best') ? '*' : '') + td.innerText.trim()).join('/')).slice(0, 8)));
await page.screenshot({ path: `${out}/v-compare.png`, fullPage: true });
await page.goto(D + '#money'); await page.waitForTimeout(300);
console.log('6 offers label', await page.locator('.bb-loan-amount').innerText());
const f = page.locator('.bb-offer-form input');
await f.nth(2).fill('abc'); await page.locator('.bb-offer-form button[type=submit]').click(); await page.waitForTimeout(200);
console.log('6 invalid', await f.nth(0).evaluate((e) => e.validationMessage), '|', await f.nth(2).evaluate((e) => e.validity.valid));
await page.goto(D + '#settings'); await page.waitForTimeout(300);
await page.getByLabel('English', { exact: true }).check(); await page.waitForTimeout(300);
await page.goto(D + '#money'); await page.waitForTimeout(300);
console.log('7 EN equity', await page.locator('.bb-set-list button.bb-editable').first().innerText());
console.log('ERRORS', errors);
await ctx.close();
