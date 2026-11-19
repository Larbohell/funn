// Clicks every control we add to finn.no, in the PRODUCTION build (closed
// shadow roots), with real mouse clicks and typing, and checks that each one
// actually changes what is stored. Exits non-zero on any failure.
//
//   npm run build && node e2e/controls.mjs
//
// Written after tags and strike reasons on search cards silently did nothing
// in store builds while the open-root e2e build passed (19 Nov 2026).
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
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ui = await closedUI(page);

const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const listing = async (id) => (await store())[`listing:${id}`];
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 2000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
async function go(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(1200);
}

// ---------------- Search cards ----------------
await go('https://www.finn.no/realestate/homes/search.html');
const CARD = '[data-boligbok="card"]';
const card = (i) => ui.loc('.bb-card', { host: CARD, hostIndex: i });
const cardId = (i) => page.locator(`article:has(> ${CARD})`).nth(i).locator('a[href*="finnkode="]').first().getAttribute('href').then((h) => h.match(/finnkode=(\d+)/)[1]);
const pop = () => ui.loc('.bb-pop');
check('card bars injected', (await ui.hosts(CARD)) > 5, `${await ui.hosts(CARD)} cards`);

// Tags
const id1 = await cardId(1);
await card(1).loc('button[aria-label="Merkelapper"]').click();
await ui.loc('.bb-pop .bb-mark', { hasText: 'Kanskje' }).click();
check('card: tag applies', (await until(async () => (await listing(id1))?.tags.includes('maybe')) ) === true, JSON.stringify((await listing(id1))?.tags));
check('card: popover stays open after picking', (await pop().count()) === 1);
await ui.loc('.bb-pop .bb-mark', { hasText: 'Kanskje' }).click();
check('card: tag toggles off', await until(async () => !(await listing(id1))?.tags.includes('maybe')));
await ui.loc('.bb-pop .bb-tag-add').click();
await page.waitForTimeout(200);
await page.keyboard.type('Nær skolen');
await ui.loc('.bb-pop .bb-swatch').nth(2).click();
await ui.loc('.bb-pop .bb-tag-new button[aria-label]', { hasText: '' }).last().click();
const custom = await until(async () => (await store()).settings?.tags?.find((t) => t.label === 'Nær skolen'));
check('card: new tag is created', !!custom);
check('card: new tag is applied', await until(async () => (await listing(id1))?.tags.includes(custom?.id)));
// Close by clicking outside
await page.mouse.click(30, 450);
check('card: click outside closes popover', await until(async () => (await pop().count()) === 0));
// Escape closes
await card(1).loc('button[aria-label="Merkelapper"]').click();
await page.keyboard.press('Escape');
check('card: Escape closes popover', await until(async () => (await pop().count()) === 0));

// Note
await card(1).loc('button[aria-label="Notat"]').click();
await page.waitForTimeout(300);
await page.keyboard.type('Bratt innkjørsel');
check('card: note saves', await until(async () => (await listing(id1))?.note === 'Bratt innkjørsel', 3000));
await page.keyboard.press('Escape');
check('card: note line shows on bar', (await card(1).loc('.bb-card-note').innerText()).includes('Bratt'));

// Strike, then undo from the toast
const id2 = await cardId(2);
await card(2).loc('button[aria-label="Velg bort"]').click();
check('card: strike', await until(async () => !!(await listing(id2))?.rejected));
await ui.loc('.bb-toast button').click();
check('card: toast undo restores', await until(async () => !(await listing(id2))?.rejected));

// Strike, then give a reason ("Hvorfor?") by chip and by typing
const id3 = await cardId(3);
await card(3).loc('button[aria-label="Velg bort"]').click();
await until(async () => !!(await listing(id3))?.rejected);
await ui.loc('.bb-card--struck button.bb-link', { host: CARD, hostIndex: 3 }).click();
await ui.loc('.bb-pop .bb-reason', { hasText: 'Pris' }).click();
check('card: reason chip saves', await until(async () => (await listing(id3))?.rejected?.reason === 'Pris'), JSON.stringify((await listing(id3))?.rejected));
await ui.loc('.bb-card--struck .bb-reason-btn', { host: CARD, hostIndex: 3 }).click();
await ui.loc('.bb-pop input').click();
await page.keyboard.press('Control+A');
await page.keyboard.type('For liten bod');
await page.keyboard.press('Enter');
check('card: typed reason saves', await until(async () => (await listing(id3))?.rejected?.reason === 'For liten bod'));
await ui.loc('.bb-card--struck .bb-btn', { host: CARD, hostIndex: 3 }).click();
check('card: restore', await until(async () => !(await listing(id3))?.rejected));

// A struck line still opens the listing (title is a link)
const id4 = await cardId(4);
await card(4).loc('button[aria-label="Velg bort"]').click();
await until(async () => !!(await listing(id4))?.rejected);
await ui.loc('.bb-card--struck a.bb-card-struck-title', { host: CARD, hostIndex: 4 }).click();
check('card: struck line opens the listing', await until(async () => page.url().includes(`finnkode=${id4}`), 8000), page.url());
await page.waitForTimeout(2500);
check('panel: shows the home as struck', (await ui.loc('.bb-p-struck').count()) === 1);

// ---------------- Struck homes elsewhere on Finn ----------------
const strikeId = (id, on = true) =>
  sw.evaluate(
    async ([id, on]) => {
      const key = `listing:${id}`;
      const cur = (await chrome.storage.local.get(key))[key] ?? { id, kind: 'buy', url: `https://www.finn.no/${id}`, facts: {}, note: '', tags: [], overrides: {}, addedAt: Date.now(), updatedAt: Date.now(), changes: [] };
      if (on) cur.rejected = { at: Date.now() };
      else delete cur.rejected;
      await chrome.storage.local.set({ [key]: cur });
    },
    [id, on],
  );
const MARKED = '[data-boligbok-struck]';
// A project lists its units as links to each unit's own listing.
await go('https://www.finn.no/realestate/project/ad.html?finnkode=480366688');
const unitHref = await page.locator('a[href^="https://www.finn.no/4"], a[href^="/4"]').first().getAttribute('href').catch(() => null);
if (unitHref) {
  const unit = unitHref.match(/(\d{6,})/)[1];
  await strikeId(unit);
  check('elsewhere: struck project unit is marked live', await until(async () => (await page.locator(MARKED).count()) > 0, 3000));
  check('elsewhere: marked unit says the user ruled it out', ((await page.locator(MARKED).first().getAttribute('title')) ?? '').startsWith('Du valgte bort'));
  check('elsewhere: marked unit is still a link', (await page.locator(`${MARKED} a[href*="${unit}"], a${MARKED}[href*="${unit}"]`).count()) > 0);
  await strikeId(unit, false);
  check('elsewhere: restoring unmarks it', await until(async () => (await page.locator(MARKED).count()) === 0, 3000));
  check('elsewhere: restoring drops the tooltip', (await page.locator('[data-boligbok-titled]').count()) === 0);
} else check('elsewhere: project page lists units', false, 'no unit links found');
// Finn's front page (recommendations).
await go('https://www.finn.no/');
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 1200); await page.waitForTimeout(300); }
const recHref = await page.locator('a[href^="/4"]').first().getAttribute('href').catch(() => null);
if (recHref) {
  const rec = recHref.match(/(\d{6,})/)[1];
  await strikeId(rec);
  check('elsewhere: struck home on the front page is marked', await until(async () => (await page.locator(`${MARKED}:has(a[href="/${rec}"]), a${MARKED}[href="/${rec}"]`).count()) > 0, 3000));
  await page.locator(MARKED).first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'e2e/out/struck-frontpage.png' });
  await strikeId(rec, false);
} else console.log('skip front page check: no recommendations shown');

// ---------------- Listing panel ----------------
const LID = '481331672';
await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${LID}`);
const P = (sel, o) => ui.loc(`.bb-panel ${sel}`, o);
check('panel injected', (await ui.loc('.bb-panel').count()) === 1);
await P('.bb-tagpick .bb-mark', { hasText: 'Sterk kandidat' }).click();
check('panel: tag applies', await until(async () => (await listing(LID))?.tags.includes('strong')));
await P('.bb-tag-add').click();
await page.waitForTimeout(200);
await page.keyboard.type('Utsikt');
await page.keyboard.press('Enter');
check('panel: new tag via Enter', await until(async () => {
  const t = (await store()).settings.tags.find((x) => x.label === 'Utsikt');
  return t && (await listing(LID)).tags.includes(t.id);
}));
await P('.bb-note').click();
await page.keyboard.type('Spør om fuktmåling');
check('panel: note saves', await until(async () => (await listing(LID))?.note === 'Spør om fuktmåling', 3000));
if (!(await P('button.bb-editable').count())) await P('.bb-disclose').click();
check('panel: ledger opens', (await P('button.bb-editable').count()) > 0);
await P('button.bb-editable').first().click();
await page.waitForTimeout(200);
await page.keyboard.press('Control+A');
await page.keyboard.type('3500000');
await page.keyboard.press('Enter');
check('panel: ledger edit saves', await until(async () => Object.values((await listing(LID))?.overrides ?? {}).includes(3500000)), JSON.stringify((await listing(LID))?.overrides));
await P('.bb-p-foot .bb-btn--pen').click();
await P('.bb-reason', { hasText: 'Beliggenhet' }).click();
await P('.bb-strike-form button[type=submit]').click();
check('panel: strike with reason', await until(async () => (await listing(LID))?.rejected?.reason === 'Beliggenhet'), JSON.stringify((await listing(LID))?.rejected));
await P('.bb-p-struck button').click();
check('panel: restore', await until(async () => !(await listing(LID))?.rejected));
await P('.bb-p-tools button[aria-label]').nth(1).click();
check('panel: tuck away shows ribbon', await until(async () => (await ui.loc('.bb-ribbon').count()) === 1));
await ui.loc('.bb-ribbon').click();
check('panel: ribbon reopens panel', await until(async () => (await ui.loc('.bb-panel').count()) === 1));
const pages = ctx.pages().length;
await P('.bb-p-tools button[aria-label]').nth(0).click();
check('panel: book button opens dashboard', await until(async () => ctx.pages().some((p) => p.url().includes('dashboard.html'))), `${pages} → ${ctx.pages().length} tabs`);

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(failed ? `${failed} FAILED` : 'all controls work');
await ctx.close();
process.exit(failed ? 1 : 0);
