// "Skjul panelet" must hide the panel on the FIRST click, also right after
// the "Velg bort" form was open (it used to need a second click).
//   npm run build && node e2e/panel-hide.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const ui = await closedUI(page);
const settings = async () => (await sw.evaluate(() => chrome.storage.local.get('settings'))).settings ?? {};
let failed = 0;
const check = (name, ok, d = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`); };
const P = (sel, o) => ui.loc(`.bb-panel ${sel}`, o);
const ID = process.env.LID ?? '481331672';
await page.goto(`https://www.finn.no/realestate/homes/ad.html?finnkode=${ID}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(() => document.querySelectorAll('[id^="sp_message_container"]').forEach((e) => e.remove()));
await page.waitForTimeout(800);

const scenarios = [
  ['after the gallery, form opened then Escape (the tour)', async () => {
    const seeAll = P('.bb-photo-btns button');
    if (await seeAll.count()) {
      await seeAll.first().click(); await page.waitForTimeout(800);
      const pin = ui.loc('.bb-g .bb-g-tile button[aria-label="Fest"]');
      if (await pin.count()) { await pin.nth(1).click(); await page.waitForTimeout(300); }
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    }
    await P('.bb-p-foot .bb-btn--pen').click(); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  }],
  ['form open, input focused', async () => { await P('.bb-p-foot .bb-btn--pen').click(); await page.waitForTimeout(400); }],
  ['form open, a reason picked', async () => { await P('.bb-p-foot .bb-btn--pen').click(); await page.waitForTimeout(400); await P('.bb-reason').first().click(); await page.waitForTimeout(200); }],
  ['form opened and cancelled', async () => { await P('.bb-p-foot .bb-btn--pen').click(); await page.waitForTimeout(400); await P('.bb-strike-form .bb-btn--quiet').click(); await page.waitForTimeout(200); }],
  ['form opened, Escape', async () => { await P('.bb-p-foot .bb-btn--pen').click(); await page.waitForTimeout(400); await page.keyboard.press('Escape'); await page.waitForTimeout(200); }],
  ['note typed, then hide', async () => { await P('.bb-note').click(); await page.keyboard.type('x'); await page.waitForTimeout(100); }],
];
for (const [name, prep] of scenarios) {
  await prep();
  if (process.env.DEBUG) {
    const btn = P('.bb-p-tools button[aria-label="Skjul panelet"]');
    const b = await btn.boundingBox();
    console.log('gallery open:', await ui.loc('.bb-g').count(), 'form open:', await P('.bb-strike-form').count(), 'box', JSON.stringify(b));
    console.log('active:', await ui.loc('.bb-panel').evaluate((el) => { const r = el.getRootNode(); const a = r.activeElement; return a ? a.outerHTML.slice(0, 80) : 'none'; }));
    console.log('at point:', await ui.loc('.bb-panel').evaluate((el, b) => { const r = el.getRootNode(); const e = r.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e ? e.outerHTML.slice(0, 100) : 'none'; }, b));
    console.log('scrollY', await page.evaluate(() => scrollY), 'html overflow', await page.evaluate(() => document.documentElement.style.overflow));
  }
  await P('.bb-p-tools button[aria-label="Skjul panelet"]').click();
  await page.waitForTimeout(600);
  const hidden = (await ui.loc('.bb-panel').count()) === 0 && (await settings()).panelOpen === false;
  check(`one click hides the panel: ${name}`, hidden);
  // Bring it back for the next round.
  if ((await ui.loc('.bb-ribbon').count()) > 0) await ui.loc('.bb-ribbon').click();
  else await P('.bb-p-tools button[aria-label="Skjul panelet"]').click();
  await page.waitForTimeout(600);
}
await ctx.close();
process.exit(failed ? 1 : 0);
