// Amount fields group thousands while you type, in the PRODUCTION build with
// real keys: the caret stays by the digit it was next to, Backspace/Delete
// step over the spaces, pasted "kr 3.400.000" is cleaned up, rate fields keep
// a decimal comma, and what is stored is a plain number. Covers the book
// (Økonomi, loan offers), the listing panel on finn.no (closed shadow root)
// and English grouping.
//
//   npm run build && node e2e/number-input.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { adUrl, liveListing } from './live.mjs';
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
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const errors = [];
// Finn's own scripts throw now and then (tracking); only ours count.
const watch = (p) => p.on('pageerror', (e) => (p.url().startsWith('chrome-extension') || /chrome-extension:/.test(e.stack ?? '')) && errors.push(`${p.url().slice(0, 60)}: ${e.message}`));
ctx.on('page', watch);

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
const until = async (fn, ms = 2000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await fn().catch(() => false)) return true;
  return false;
};

const D = `chrome-extension://${extId}/dashboard.html`;
const dash = await ctx.newPage();
watch(dash);
const store = () => dash.evaluate(() => chrome.storage.local.get(null));
await dash.goto(D);
await dash.evaluate(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...(settings ?? {}), guideDone: true, twinPhotos: 'two', calendarAsked: true } })));
await dash.goto(`${D}#money`);
await dash.waitForTimeout(800);

/** Value and caret of the focused field, caret marked with "|". */
const field = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return el.value.slice(0, el.selectionStart) + '|' + el.value.slice(el.selectionEnd);
});

/** Puts text on the real clipboard with the copy command, from a scratch
 *  field (do it before opening an edit field, which closes when it blurs). */
async function copy(page, text) {
  await page.evaluate((t) => {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }, text);
}
async function keys(page, ...k) {
  for (const x of k) await page.keyboard.press(x);
}
async function caretAt(page, n) {
  await keys(page, 'Home', ...Array(n).fill('ArrowRight'));
}

// ---- Equity in Økonomi: digit by digit ----
const equity = dash.locator('.bb-set-list button.bb-editable[data-bb-label="Egenkapital"]').first();
await equity.click();
await dash.waitForTimeout(200);
check('book: field is a numeric keypad field', (await dash.evaluate(() => document.activeElement.inputMode)) === 'numeric');
await keys(dash, 'Control+A', 'Backspace');
const seen = [];
for (const d of '2150000') {
  await dash.keyboard.type(d);
  seen.push(await field(dash));
}
check('book: groups while typing, caret stays at the end', seen.join(' / ') === '2| / 21| / 215| / 2 150| / 21 500| / 215 000| / 2 150 000|', seen.join(' / '));

// ---- Typing in the middle ----
await caretAt(dash, 3); // "2 1|50 000"
await dash.keyboard.type('9');
check('book: typing in the middle keeps the caret by the new digit', (await field(dash)) === '21 9|50 000', await field(dash));

// ---- Backspace right after a space takes the digit before it ----
await caretAt(dash, 3); // "21 |950 000"
await dash.keyboard.press('Backspace');
check('book: Backspace after a space removes the digit, not the space', (await field(dash)) === '2| 950 000', await field(dash));
await dash.keyboard.press('Backspace');
check('book: Backspace at the start of a group regroups', (await field(dash)) === '|950 000', await field(dash));

// ---- Delete right before a space ----
await dash.keyboard.type('1'); // "1|950 000" -> "1 950 000" with the caret before the space
check('book: caret before a new space', (await field(dash)) === '1| 950 000', await field(dash));
await dash.keyboard.press('Delete');
check('book: Delete before a space removes the next digit', (await field(dash)) === '1|50 000', await field(dash));

// ---- Letters are ignored ----
await dash.keyboard.press('End');
await dash.keyboard.type('x');
check('book: letters are ignored', (await field(dash)) === '150 000|', await field(dash));

// ---- Paste ----
await dash.keyboard.press('Escape');
await copy(dash, 'kr 3.400.000');
await equity.click();
await dash.waitForTimeout(200);
await keys(dash, 'Control+A', 'Control+V');
check('book: pasted "kr 3.400.000" becomes 3 400 000', (await field(dash)) === '3 400 000|', await field(dash));
await dash.keyboard.press('Enter');
check('book: equity stored as a plain number', await until(async () => (await store()).settings?.equity === 3400000), JSON.stringify((await store()).settings?.equity));

// ---- Re-opening shows the grouped number ----
await equity.click();
await dash.waitForTimeout(200);
const value = (page) => page.evaluate(() => document.activeElement.value);
check('book: re-opened field shows the grouped amount', (await value(dash)) === '3 400 000', await value(dash));
await dash.keyboard.press('Escape');

// ---- What the bank lends ----
await dash.locator('.bb-loan-amount button.bb-editable').click();
await dash.waitForTimeout(200);
await keys(dash, 'Control+A');
await dash.keyboard.type('4200000');
check('book: "Banken låner deg opptil" groups', (await field(dash)) === '4 200 000|', await field(dash));
await dash.keyboard.press('Enter');
check('book: loan amount stored plain', await until(async () => (await store()).offers?.amount === 4200000));

// ---- New loan offer: rate keeps a decimal comma, fees group ----
const form = dash.locator('.bb-offer-form');
await form.locator('input').nth(0).fill('Testbank');
await form.locator('input').nth(1).click();
await dash.keyboard.type('3200000');
check('book: offer amount groups', (await field(dash)) === '3 200 000|', await field(dash));
await form.locator('input').nth(2).click();
check('book: rate field has a decimal keypad', (await dash.evaluate(() => document.activeElement.inputMode)) === 'decimal');
await dash.keyboard.type('4.895');
check('book: rate turns "." into a comma and keeps two decimals', (await field(dash)) === '4,89|', await field(dash));
await form.locator('input').nth(3).click();
await dash.keyboard.type('1250');
check('book: monthly fee groups', (await field(dash)) === '1 250|', await field(dash));
await copy(dash, '2 500,- kr');
await form.locator('input').nth(4).click();
await dash.keyboard.press('Control+V');
check('book: pasted setup fee "2 500,- kr" becomes 2 500', (await field(dash)) === '2 500|', await field(dash));
await form.locator('button[type=submit]').click();
const offer = async () => (await store()).offers?.offers?.find((o) => o.bank === 'Testbank');
check('book: offer stored with plain numbers', await until(async () => { const o = await offer(); return o?.ratePct === 4.89 && o.feeMonthly === 1250 && o.setupFee === 2500 && o.amount === 3200000; }), JSON.stringify(await offer()));

// ---- Rate in the offers table ----
await dash.locator('button.bb-editable[data-bb-label="Nominell rente"]').first().click();
await dash.waitForTimeout(200);
check('book: rate edit shows a decimal comma', (await value(dash)) === '4,89', await value(dash));
await keys(dash, 'End', 'Backspace');
await dash.keyboard.type('5');
await dash.keyboard.press('Enter');
check('book: rate edit stored', await until(async () => (await offer())?.ratePct === 4.85), JSON.stringify(await offer()));

// ---- Listing panel on finn.no (closed shadow root) ----
const page = await ctx.newPage();
watch(page);
const ui = await closedUI(page);
const LID = await liveListing();
await page.goto(adUrl(LID), { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
for (const f of page.frames()) {
  const b = f.locator('button:has-text("Godta alle")');
  if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
}
await page.waitForTimeout(1200);
const P = (sel) => ui.loc(`.bb-panel ${sel}`);
const PRICE = 'button.bb-editable[data-bb-label="Pris du regner med"]';
if (!(await P(PRICE).count())) { await P('button.bb-disclose').click(); await page.waitForTimeout(300); }
await P(PRICE).click();
await page.waitForTimeout(300);
const panelField = () => P('input.bb-edit-input').evaluate((el) => el.value.slice(0, el.selectionStart) + '|' + el.value.slice(el.selectionEnd));
const panelValue = await P('input.bb-edit-input').evaluate((el) => el.value);
check('panel: price field opens grouped', /^\d{1,3}( \d{3})+$/.test(panelValue), panelValue);
await keys(page, 'Control+A');
await page.keyboard.type('3500000');
check('panel: price groups while typing', (await panelField()) === '3 500 000|', await panelField());
await caretAt(page, 2); // "3 |500 000"
await page.keyboard.press('Backspace');
check('panel: Backspace after a space removes the digit', (await panelField()) === '|500 000', await panelField());
await page.keyboard.type('4');
await page.keyboard.press('Enter');
const listing = async () => (await store())[`listing:${LID}`];
check('panel: price stored plain', await until(async () => Object.values((await listing())?.overrides ?? {}).includes(4500000)), JSON.stringify((await listing())?.overrides));

// ---- English groups with commas ----
await dash.goto(`${D}#settings`);
await dash.waitForTimeout(600);
await dash.locator('input[name="lang"]').nth(1).check();
await dash.waitForTimeout(300);
await dash.goto(`${D}#money`);
await dash.waitForTimeout(800);
await dash.locator('.bb-set-list button.bb-editable[data-bb-label="Equity"]').first().click();
await dash.waitForTimeout(200);
await keys(dash, 'Control+A');
await dash.keyboard.type('2150000');
check('en: groups with commas', (await field(dash)) === '2,150,000|', await field(dash));
await dash.keyboard.press('Enter');
check('en: stored plain', await until(async () => (await store()).settings?.equity === 2150000), JSON.stringify((await store()).settings?.equity));

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
