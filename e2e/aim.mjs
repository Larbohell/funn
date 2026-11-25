// Buying or renting is asked once and then shapes the book (Lars,
// 2026-11-23): no buy/rent tabs in Boliger, homes saved the other way one
// quiet link away, Finances asks only what fits, Settings can switch.
// Production build, real clicks. Usage: node e2e/aim.mjs   EXT=<dir> for another build.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  viewport: { width: 1440, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no|finn\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) await p.close().catch(() => {});

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};
const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const until = async (f, ms = 3000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await f()) return true;
  return false;
};
const base = { guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true };
const reset = async (settings, n = 0, kinds) => {
  await sw.evaluate(async (settings) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({ settings });
  }, settings);
  if (!n) return;
  await sw.evaluate(seedBook, [n]);
  if (kinds)
    await sw.evaluate(async (kind) => {
      const all = await chrome.storage.local.get(null);
      const patch = {};
      for (const [k, l] of Object.entries(all)) if (k.startsWith('listing:')) patch[k] = { ...l, kind };
      await chrome.storage.local.set(patch);
    }, kinds);
};

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const open = async (hash) => {
  await page.goto('about:blank');
  await page.goto(`chrome-extension://${extId}/dashboard.html#${hash}`);
  await page.waitForTimeout(700);
};

// 1. Nothing saved, not said: both doors, and the one taken answers it.
await reset({ ...base });
await open('homes');
check('empty, unknown: asks buy or rent, no Finn buttons yet', (await page.locator('.bb-welcome [data-bb-aim]').count()) === 2 && (await page.locator('.bb-empty a.bb-btn').count()) === 0);
await page.locator('.bb-welcome [data-bb-aim="rent"]').click();
check('empty: picking rent means renting', await until(async () => (await store()).settings?.aim === 'rent'));
await page.waitForTimeout(300);
check('empty, renting (guide done): one quiet link to rentals', (await page.locator('.bb-welcome a[href*="lettings"]').count()) === 1 && (await page.locator('.bb-welcome a[href*="realestate/homes"]').count()) === 0);

// 2. Homes all of one kind answer it without a question.
await reset({ ...base }, 8, 'rent');
await open('homes');
check('only rentals saved: renting, no question', await until(async () => (await store()).settings?.aim === 'rent') && (await page.locator('.bb-aim-ask').count()) === 0);

// 3. Mixed homes: asked once, in Boliger.
await reset({ ...base }, 20);
await open('homes');
check('mixed homes: no buy/rent tabs', (await page.locator('.bb-kind').count()) === 0);
check('mixed homes, unknown: asked once', (await page.locator('.bb-aim-ask').count()) === 1);
await page.locator('.bb-aim-ask [data-bb-aim="buy"]').click();
check('answer saved', await until(async () => (await store()).settings?.aim === 'buy'));
await page.waitForTimeout(300);
check('question gone after answering', (await page.locator('.bb-aim-ask').count()) === 0);
const st = await store();
const listings = Object.values(st).filter((l) => l?.id && l.kind);
const live = (k) => listings.filter((l) => l.kind === k && !l.rejected && l.facts.status === 'active').length;
const rows = () => page.locator('.bb-table tbody tr.bb-row, .bb-table tbody tr[data-id]').count();
check('rentals one quiet link away', (await page.locator('[data-bb-other="show"]').count()) === 1, await page.locator('.bb-other-kind').innerText().catch(() => ''));
const priceHead = async () => (await page.locator('.bb-table thead').innerText()).includes('Leie');
check('buying: price column, not rent', !(await priceHead()));
await page.locator('[data-bb-other="show"]').click();
await page.waitForTimeout(300);
check('showing rentals: rent column and a way back', (await priceHead()) && (await page.locator('[data-bb-other="back"]').count()) === 1);
await page.locator('[data-bb-other="back"]').click();
await page.waitForTimeout(300);
check('back to buying', !(await priceHead()));

// 4. Finances follows: buying shows equity, offers and the samboeravtale.
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, together: true } });
});
await open('money');
const money = () => page.locator('.bb-money').innerText();
check('buying: loan offers and equity', (await page.locator('#offers').count()) === 1 && (await money()).includes('Egenkapital'));
check('buying: samboeravtale link', (await page.locator('a[href="#agreement"]').count()) === 1);
check('buying: no hedging', !/kjøper eller leier/i.test(await money()));

// 5. Settings switches to renting; Finances drops the buying parts.
await open('settings');
check('settings: buy chosen', await page.locator('input[name="aim"]').first().isChecked());
await page.locator('input[name="aim"]').nth(1).check();
check('settings: renting saved', await until(async () => (await store()).settings?.aim === 'rent'));
await open('money');
check('renting: no loan offers, no equity', (await page.locator('#offers').count()) === 0 && !(await money()).includes('Egenkapital'));
check('renting: no samboeravtale link', (await page.locator('a[href="#agreement"]').count()) === 0);
check('renting: rent split, no ownership slider', (await page.locator('input[name="rentPayBy"]').count()) === 2 && (await page.locator('#bb-own').count()) === 0 && (await page.locator('input[name="payBy"]').count()) === 0);
check('renting: plain wording', (await money()).includes('Vi er to som leier') && !/kjøper eller leier/i.test(await money()));
await open('homes');
const rentListed = await page.locator('.bb-table thead').innerText().catch(() => '');
check('renting: Boliger lists rentals', rentListed.includes('Leie'));
check('renting: homes for sale one link away', (await page.locator('.bb-other-kind').innerText().catch(() => '')).includes('til salgs'));

// 6. The walk-through asks first, when not known, and renting skips loan questions.
await reset({ twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true });
await open('money');
check('guide opens on a first visit', (await page.locator('.bb-guide').count()) === 1);
check('guide starts with buy or rent', (await page.locator('#bb-guide-q').innerText()).includes('kjøpe eller leie'));
await page.locator('.bb-guide [data-bb-aim="rent"]').click();
check('guide: renting saved', await until(async () => (await store()).settings?.aim === 'rent'));
await page.waitForTimeout(200);
check('guide: then alone or together, about renting', (await page.locator('#bb-guide-q').innerText()).includes('Leier du alene'));
check('guide: renting alone is four questions', (await page.locator('.bb-guide-count').innerText()) === '2 av 4');
await page.locator('.bb-guide-tile').first().click();
await page.waitForTimeout(200);
check('guide: asks for take-home pay', (await page.locator('#bb-guide-q').innerText()).includes('utbetalt'));
await page.locator('.bb-guide input').fill('38000');
await page.locator('.bb-guide button[type="submit"]').click();
await page.waitForTimeout(250);
check('guide: asks what you want left once the rent is paid', (await page.locator('#bb-guide-q').innerText()).includes('når husleia er betalt'));
await page.locator('.bb-guide input').fill('20000');
await page.locator('.bb-guide button[type="submit"]').click();
check('guide: pay and wanted left saved, guide done', await until(async () => { const s = (await store()).settings; return s?.incomeMonthly === 38000 && s.leftMonthly === 20000 && s.guideDone === true; }));

// 7. Known already: the guide doesn't ask again.
await reset({ aim: 'buy', twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true });
await open('money');
check('known: guide starts with alone or together', (await page.locator('#bb-guide-q').innerText()).includes('Kjøper du alene'));

// 8. English.
await reset({ ...base, aim: 'rent', locale: 'en', together: true });
await open('money');
check('en: renting wording', (await money()).includes('Two of us are renting'));

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
