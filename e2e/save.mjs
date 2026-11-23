// The save toggle (panel and search cards) and the book table's tag cell,
// select-all box and bulk actions. Production build, real clicks.
//
//   npm run build && node e2e/save.mjs        (SHOTS=dir to keep screenshots)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const shots = process.env.SHOTS ? resolve(process.env.SHOTS) : null;
if (shots) mkdirSync(shots, { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
// The one-time questions (two-photo cards, calendar, background checks) are
// answered, as they would be after a first visit: the two-photo popup sits
// over the card bar until it is answered.
await sw.evaluate(() => chrome.storage.local.set({ settings: { twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true } }));
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => !/#418/.test(e.message) && errors.push(e.message));
const ui = await closedUI(page);

const store = () => sw.evaluate(() => chrome.storage.local.get(null));
const listing = async (id) => (await store())[`listing:${id}`];
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 2500) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await page.waitForTimeout(100);
  }
}
async function shot(name, clip) {
  if (!shots) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${shots}/${name}.png`, ...(clip ? { clip } : {}) });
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
await go('https://www.finn.no/realestate/homes/search.html?location=0.20061');
const CARD = '[data-boligbok="card"]';
const card = (i) => ui.loc('.bb-card', { host: CARD, hostIndex: i });
const cardId = (i) => page.locator(`article:has(> ${CARD})`).nth(i).locator('a[href*="finnkode="]').first().getAttribute('href').then((h) => h.match(/finnkode=(\d+)/)[1]);
const SAVE = 'button[data-bb-save]';

const c1 = await cardId(1);
await page.locator(`article:has(> ${CARD})`).nth(1).scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
check('card: save button says "Lagre"', (await card(1).loc(SAVE).getAttribute('aria-label')) === 'Lagre');
await card(1).loc(SAVE).click();
check('card: save puts the home in the book', await until(async () => !!(await listing(c1))));
check('card: the first saved home, for sale, means buying', await until(async () => (await store()).settings?.aim === 'buy'));
check('card: button turns into "Lagret"', await until(async () => (await card(1).loc(SAVE).getAttribute('aria-pressed')) === 'true'));
const art1 = await page.locator(`article:has(> ${CARD})`).nth(1).boundingBox();
await shot('card-saved', { x: art1.x - 8, y: art1.y - 8, width: art1.width + 16, height: art1.height + 16 });
// Untagged, no note: unsaving goes straight away, with undo.
await card(1).loc(SAVE).click();
check('card: unsave without tags/note needs no confirm', await until(async () => !(await listing(c1))));
check('card: unsave shows undo', await until(async () => (await ui.loc('.bb-toast').innerText()).includes('Fjernet')));
await ui.loc('.bb-toast button').click();
check('card: undo puts it back', await until(async () => !!(await listing(c1))));

// A tag saves the home on its own; unsaving it then asks first.
const c2 = await cardId(2);
await page.locator(`article:has(> ${CARD})`).nth(2).scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await card(2).loc('button[aria-label="Merkelapper"]').click();
await ui.loc('.bb-pop .bb-mark', { hasText: 'Kanskje' }).click();
check('card: a tag saves the home', await until(async () => (await listing(c2))?.tags.includes('maybe')));
check('card: save button follows the tag', await until(async () => (await card(2).loc(SAVE).getAttribute('aria-pressed')) === 'true'));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await card(2).loc(SAVE).click();
check('card: unsave of a tagged home asks first', await until(async () => (await ui.loc('.bb-pop .bb-unsave').count()) === 1));
check('card: the question says what goes', (await ui.loc('.bb-pop .bb-unsave').innerText()).includes('Merkelappene dine forsvinner også'));
await shot('card-unsave-confirm');
await ui.loc('.bb-pop .bb-unsave .bb-btn--quiet').click();
check('card: "Behold" keeps it', (await ui.loc('.bb-pop').count()) === 0 && !!(await listing(c2)));
await card(2).loc(SAVE).click();
await ui.loc('.bb-pop [data-bb-unsave="confirm"]').click();
check('card: confirm removes it', await until(async () => !(await listing(c2))));
await ui.loc('.bb-toast button').click();
check('card: undo brings the tag back', await until(async () => (await listing(c2))?.tags.includes('maybe')));

// ---------------- Listing panel ----------------
const LID = await cardId(3);
await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${LID}`);
const P = (sel, o) => ui.loc(`.bb-panel ${sel}`, o);
check('panel: no explainer box any more', (await P('.bb-p-saved').count()) === 0);
check('panel: toggle is the icon "Lagre"', (await P('[data-bb-save]').getAttribute('aria-label')) === 'Lagre' && (await P('[data-bb-save]').innerText()).trim() === '');
const head = await P('.bb-p-head').boundingBox();
await shot('panel-unsaved', { x: head.x, y: head.y, width: head.width, height: head.height + 80 });
await P('[data-bb-save]').click();
check('panel: save puts the home in the book', await until(async () => !!(await listing(LID))));
check('panel: toggle turns into "Lagret"', await until(async () => (await P('[data-bb-save]').getAttribute('aria-label')) === 'Lagret'));
await shot('panel-saved', { x: head.x, y: head.y, width: head.width, height: head.height + 80 });
await P('[data-bb-save]').click();
check('panel: unsave without tags/note goes at once', await until(async () => !(await listing(LID))));
await P('.bb-note').click();
await page.waitForTimeout(300);
await page.keyboard.type('Fin utsikt');
check('panel: a note saves the home', await until(async () => (await listing(LID))?.note === 'Fin utsikt', 4000));
check('panel: toggle follows the note', await until(async () => (await P('[data-bb-save]').getAttribute('aria-pressed')) === 'true'));
await P('[data-bb-save]').click();
check('panel: unsave of a home with a note asks first', await until(async () => (await P('.bb-unsave').count()) === 1));
check('panel: the question names the note', (await P('.bb-unsave').innerText()).includes('Notatet ditt forsvinner også'));
const head2 = await P('.bb-p-head').boundingBox();
await shot('panel-unsave-confirm', { x: head2.x, y: head2.y, width: head2.width, height: head2.height + 40 });
await P('.bb-unsave .bb-btn--quiet').click();
check('panel: "Behold" keeps it', (await P('.bb-unsave').count()) === 0 && (await listing(LID))?.note === 'Fin utsikt');
const toggleFocused = () => P('[data-bb-save]').evaluate((el) => el.getRootNode().activeElement === el);
check('panel: "Behold" hands focus back to the toggle', await until(toggleFocused));
await P('[data-bb-save]').click();
await until(async () => (await P('.bb-unsave').count()) === 1);
await page.waitForTimeout(200);
await page.keyboard.press('Escape');
check('panel: Escape closes the question', await until(async () => (await P('.bb-unsave').count()) === 0));
check('panel: Escape hands focus back to the toggle', await until(toggleFocused));
check('panel: Escape keeps the panel open', (await ui.loc('.bb-panel').count()) === 1);
check('panel: no button row at the bottom', (await P('.bb-p-foot').count()) === 0);
// Ruled out: stays in the book, the toggle steps aside.
await P('[data-bb-rule-out]').click();
await P('.bb-strike-form button[type=submit]').click();
check('panel: ruling out keeps the home in the book', await until(async () => !!(await listing(LID))?.rejected));
check('panel: no save toggle on a ruled-out home', await until(async () => (await P('[data-bb-save]').count()) === 0));
check('panel: header offers Ta tilbake', (await P('.bb-p-tools [data-bb-restore]').count()) === 1);
await P('.bb-p-struck button').click();
await until(async () => !(await listing(LID))?.rejected);

// ---------------- The book ----------------
// Seed five homes so the table has a last row and something to bulk-edit.
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(e.message));
await dash.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await dash.evaluate(async () => {
  const now = Date.now();
  const add = {};
  for (let i = 0; i < 5; i++) {
    const id = String(900000001 + i);
    add[`listing:${id}`] = {
      id, kind: 'buy', url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`,
      facts: { address: `Testveien ${i + 1}`, city: 'Oslo', askingPrice: 4000000 + i * 250000, area: 50 + i * 5, status: 'active' },
      note: '', tags: i === 0 ? ['strong'] : [], overrides: {}, addedAt: now - i * 1000, updatedAt: now, checkedAt: now, changes: [],
    };
  }
  await chrome.storage.local.set(add);
});
await dash.reload();
await dash.waitForTimeout(800);
const rows = dash.locator('.bb-table tbody tr');
const n = await rows.count();
check('book: untagged saved homes leave the tag cell blank', (await dash.locator('.bb-not-judged').count()) === 0 && (await dash.locator('.bb-tags-btn .bb-placeholder').count()) >= 4);
check('book: the filter is called "Ikke vurdert ennå"', (await dash.locator('.bb-tf', { hasText: 'Ikke vurdert ennå' }).count()) === 1);
// Last row's tag picker must be fully on screen, not cut off by the table.
const last = rows.nth(n - 1);
await last.locator('.bb-tags-btn').click();
const popBox = await dash.locator('.bb-cell-pop').boundingBox();
const vp = dash.viewportSize();
check('book: tag picker on the last row is fully visible', popBox && popBox.y >= 0 && popBox.y + popBox.height <= vp.height, JSON.stringify(popBox));
const topEl = await dash.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.bb-cell-pop') != null, { x: popBox.x + popBox.width / 2, y: popBox.y + popBox.height - 10 });
check('book: nothing covers the picker', topEl);
if (shots) await dash.screenshot({ path: `${shots}/book-tagpick-last.png` });
const lastId = (await last.locator('a.bb-home-addr').getAttribute('href')).match(/(\d{6,})/)[1];
await dash.locator('.bb-cell-pop .bb-mark', { hasText: 'Kanskje' }).click();
await dash.locator('.bb-cell-pop .bb-mark', { hasText: 'Sterk kandidat' }).click();
const two = await until(async () => { const l = await listing(lastId); return l?.tags.length === 2 && l; });
check('book: more than one tag can be added from the table', !!two, JSON.stringify((await listing(lastId))?.tags));
await dash.keyboard.press('Escape');
await dash.waitForTimeout(200);
// A row that already has a tag offers "+" for more.
const tagged = dash.locator('.bb-table tbody tr', { has: dash.locator('.bb-marks') }).first();
await tagged.hover();
await dash.waitForTimeout(300);
check('book: tagged row shows a plus for more tags', await tagged.locator('.bb-tag-more').evaluate((el) => getComputedStyle(el).opacity === '1'));
await tagged.locator('.bb-tags-btn').click();
await dash.locator('.bb-cell-pop .bb-tag-add').click();
await dash.waitForTimeout(200);
await dash.keyboard.type('Nær parken');
await dash.keyboard.press('Enter');
const custom = await until(async () => (await store()).settings?.tags?.find((t) => t.label === 'Nær parken'));
check('book: a new tag can be made from the table', !!custom);
await dash.mouse.click(5, 5);
await dash.waitForTimeout(200);
// "Ny merkelapp" makes the picker taller: on the last row it must still fit.
await last.locator('.bb-tags-btn').click();
await dash.locator('.bb-cell-pop .bb-tag-add').click();
await dash.waitForTimeout(300);
const grown = await dash.locator('.bb-cell-pop').boundingBox();
check('book: picker still fits after "Ny merkelapp" opens', grown.y >= 0 && grown.y + grown.height <= vp.height, JSON.stringify(grown));
await dash.keyboard.press('Escape');
await dash.mouse.click(5, 5);
await dash.waitForTimeout(200);

// Select all
const all = dash.locator('thead .bb-sel-col input[type=checkbox]');
check('book: header has a select-all box', (await all.count()) === 1);
await all.click();
const boxes = dash.locator('tbody .bb-sel-col input[type=checkbox]');
check('book: select-all ticks every row', (await boxes.evaluateAll((els) => els.every((e) => e.checked))) && (await dash.locator('.bb-selbar').innerText()).includes('valgt'));
check('book: more than five picked: no compare button, the bar says why', n <= 5 || ((await dash.locator('.bb-selbar .bb-btn--primary').count()) === 0 && (await dash.locator('.bb-selbar').innerText()).includes('opptil fem')));
await boxes.nth(0).click();
check('book: header box is half-ticked when some are picked', await all.evaluate((e) => e.indeterminate && !e.checked));
if (shots) await dash.screenshot({ path: `${shots}/book-selected.png` });
await all.click();
check('book: clicking the half-ticked box selects all again', await all.evaluate((e) => e.checked && !e.indeterminate));
await all.click();
check('book: and once more clears them', (await boxes.evaluateAll((els) => els.every((e) => !e.checked))) && (await dash.locator('.bb-selbar').count()) === 0);

// A new filter drops picked homes the user can no longer see.
await all.click();
await dash.locator('.bb-tf', { hasText: 'Kanskje' }).click();
await dash.waitForTimeout(300);
const shown = await dash.locator('.bb-table tbody tr').count();
const barText = await dash.locator('.bb-selbar').innerText().catch(() => '');
check('book: filtering trims the selection to what is shown', (await dash.locator('tbody .bb-sel-col input:checked').count()) === 0 ? barText === '' : !barText.includes(String(n)), `${shown} shown, bar: ${barText}`);
await dash.locator('.bb-tf', { hasText: 'Alle' }).click();
await dash.waitForTimeout(200);
if (await dash.locator('.bb-selbar').count()) await dash.locator('.bb-selbar button', { hasText: 'Fjern valg' }).click();

// Bulk actions on two homes
await boxes.nth(1).click();
await boxes.nth(2).click();
const ids = await Promise.all([1, 2].map(async (i) => (await rows.nth(i).locator('a.bb-home-addr').getAttribute('href')).match(/(\d{6,})/)[1]));
await dash.locator('[data-bb-bulk="strike"]').click();
check('book: bulk rule-out', await until(async () => (await Promise.all(ids.map(listing))).every((l) => l?.rejected)));
await dash.locator('.bb-toast button').click();
check('book: bulk rule-out undo', await until(async () => (await Promise.all(ids.map(listing))).every((l) => l && !l.rejected)));
await dash.waitForTimeout(300);
await boxes.nth(1).click();
await boxes.nth(2).click();
await dash.locator('[data-bb-bulk="remove"]').click();
check('book: bulk remove', await until(async () => (await Promise.all(ids.map(listing))).every((l) => !l)));
await dash.locator('.bb-toast button').click();
check('book: bulk remove undo', await until(async () => (await Promise.all(ids.map(listing))).every((l) => !!l)));

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
