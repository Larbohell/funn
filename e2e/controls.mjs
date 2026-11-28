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
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); if (process.env.STACKS) console.log('STACK', e.stack); });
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
  // Finn sometimes holds a navigation open for a long while; try once more.
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }));
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(1200);
}

// ---------------- Search cards ----------------
// The one-time two-photo and calendar questions are tested elsewhere; answer them up front.
await sw.evaluate(() => chrome.storage.local.get('settings').then((r) => chrome.storage.local.set({ settings: { ...r.settings, twinPhotos: 'two', calendarAsked: true } })));
await go('https://www.finn.no/realestate/homes/search.html');
const CARD = '[data-boligbok="card"]';
const card = (i) => ui.loc('.bb-card', { host: CARD, hostIndex: i });
// The listing behind the i-th card bar, found the way the extension finds it
// (the heading's search-ad-<id> first, then any link carrying a finnkode).
// Waiting for one particular link shape timed out on cards Finn renders
// without it, which stopped the whole run early.
const cardId = (i) =>
  page.evaluate(
    ([sel, i]) => {
      const card = document.querySelectorAll(sel)[i]?.parentElement;
      if (!card) throw new Error(`no card ${i}`);
      const tag = card.querySelector('[id^="search-ad-"]')?.id ?? card.querySelector('[aria-owns^="search-ad-"]')?.getAttribute('aria-owns') ?? '';
      const fromTag = tag.match(/search-ad-(\d+)/)?.[1];
      if (fromTag) return fromTag;
      for (const a of card.querySelectorAll('a[href]')) {
        const m = a.getAttribute('href').match(/finnkode=(\d+)|\/(\d{6,})(?:[/?#]|$)/);
        if (m) return m[1] ?? m[2];
      }
      throw new Error(`no finnkode on card ${i}`);
    },
    [CARD, i],
  );
// Finn moves the page a little after load, and a popover closes when its card
// leaves the view: open it again if it closed before we could use it.
async function openPop(button) {
  for (let t = 0; t < 3; t++) {
    await button().click();
    if (await until(async () => (await pop().count()) === 1, 1500)) return;
    await page.waitForTimeout(800);
  }
}
const pop = () => ui.loc('.bb-pop');
check('card bars injected', (await ui.hosts(CARD)) > 5, `${await ui.hosts(CARD)} cards`);

// Tags
const id1 = await cardId(1);
await openPop(() => card(1).loc('button[aria-label="Merkelapper"]'));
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
await openPop(() => card(1).loc('button[aria-label="Merkelapper"]'));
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
await openPop(() => ui.loc('.bb-card--struck button.bb-link', { host: CARD, hostIndex: 3 }));
await ui.loc('.bb-pop .bb-reason', { hasText: 'Pris' }).click();
check('card: reason chip saves', await until(async () => (await listing(id3))?.rejected?.reason === 'Pris'), JSON.stringify((await listing(id3))?.rejected));
await openPop(() => ui.loc('.bb-card--struck .bb-reason-btn', { host: CARD, hostIndex: 3 }));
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
// Bring the line to the middle first: at the bottom edge the undo toast can
// sit on top of it and take the click.
const struckTitle = () => ui.loc('.bb-card--struck a.bb-card-struck-title', { host: CARD, hostIndex: 4 });
await struckTitle().evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(400);
await struckTitle().click();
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
await go(adUrl(await liveListing({ section: 'project', env: 'PROJECT', need: (html) => /href="(https:\/\/www\.finn\.no)?\/4\d{7,}"/.test(html) }), 'project'));
const unitHref = await page.locator('a[href^="https://www.finn.no/4"], a[href^="/4"]').first().getAttribute('href').catch(() => null);
if (unitHref) {
  const unit = unitHref.match(/(\d{6,})/)[1];
  await strikeId(unit);
  check('elsewhere: struck project unit is marked live', await until(async () => (await page.locator(MARKED).count()) > 0, 3000));
  check('elsewhere: marked unit says the user ruled it out', ((await page.locator(MARKED).first().getAttribute('data-bb-tip')) ?? '').startsWith('Du valgte bort'));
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
const LID = await liveListing();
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
// Loan: rate, term and fee come only from loan offers.
const offers = async () => (await store()).offers ?? { offers: [] };
check('panel: no offer yet, asks for one', (await P('.bb-nudge').count()) === 1 && (await P('.bb-sum-amount').count()) === 0);
const dashOpened = ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null);
await P('.bb-nudge button').click();
let dash = await dashOpened;
dash ??= ctx.pages().find((p) => p.url().includes('dashboard.html'));
await dash.waitForLoadState('domcontentloaded');
await dash.waitForTimeout(800);
check('panel: nudge opens Finances', dash.url().includes('#money'), dash.url());
check('book: first visit to Finances opens the guide', (await dash.locator('.bb-guide').count()) === 1);
check('book: the guide starts with alone or together, five or six questions with pay and wanted left', /^1 av [56]$/.test(await dash.locator('.bb-guide-count').innerText().catch(() => '')), await dash.locator('.bb-guide-count').innerText().catch(() => ''));
await dash.locator('.bb-guide-top button').click();
await dash.waitForTimeout(300);
check('book: guide can be skipped, and stays skipped', (await dash.locator('.bb-guide').count()) === 0 && (await store()).settings?.guideDone === true);
await dash.locator('.bb-set-row .bb-whatis').first().click();
check('book: "?" opens a floating note', (await dash.locator('.bb-tip--pop.is-on').innerText().catch(() => '')).includes('BSU'));
await dash.keyboard.press('Escape');
check('book: Finances asks take-home pay, and what you want left', (await dash.locator('.bb-set-row', { hasText: 'Utbetalt i måneden' }).count()) === 1 && (await dash.locator('.bb-set-row', { hasText: 'Ønsker å ha til overs' }).count()) === 1);
// The purchase calculator is gone; what the bank lends lives on the offers.
check('book: no separate purchase calculator', (await dash.locator('.bb-afford').count()) === 0 && !(await dash.locator('main').innerText()).includes('Hva kan du kjøpe for'));
const borrow = dash.locator('.bb-loan-amount');
check('book: offers ask what the bank lends you', (await borrow.innerText().catch(() => '')).includes('Banken låner deg opptil'), await borrow.innerText().catch(() => 'none'));
await borrow.locator('button.bb-editable').click();
await dash.waitForTimeout(200);
await dash.keyboard.press('Control+A');
await dash.keyboard.type('4200000');
await dash.keyboard.press('Enter');
await dash.waitForTimeout(300);
check('book: what the bank lends is saved', (await store()).offers?.amount === 4200000, JSON.stringify((await store()).offers?.amount));
// Buying together: switch it on and give the other buyer some equity.
await dash.locator('input[name="together"]').nth(1).check();
await dash.waitForTimeout(300);
const partnerEquity = dash.locator('.bb-people tbody tr').first().locator('button.bb-editable').nth(1);
const blankBox = await partnerEquity.boundingBox();
check('book: an amount not entered yet is a blank line to fill in', (await partnerEquity.getAttribute('data-empty')) === '' && blankBox?.width > 40 && !/[–\d]/.test(await partnerEquity.evaluate((el) => el.lastChild?.nodeType === 3 ? el.lastChild.textContent : '')), JSON.stringify(blankBox));
check('book: together, pay is asked for each of you even when the split is by ownership', (await dash.locator('.bb-people tbody tr', { hasText: 'Utbetalt i måneden' }).count()) === 1);
await partnerEquity.click();
await dash.waitForTimeout(200);
await dash.keyboard.press('Control+A');
await dash.keyboard.type('300000');
await dash.keyboard.press('Enter');
await dash.waitForTimeout(300);
check('book: buying together stores the other buyer', await until(async () => { const st = (await store()).settings; return st?.together === true && st.partner?.equity === 300000; }));
check('book: together, equity shows the sum', (await dash.locator('.bb-people tbody tr', { hasText: 'Egenkapital' }).first().locator('.bb-people-sum').innerText()).replace(/\s/g, '') === String(500000 + 300000));
await dash.locator('input[name="payBy"]').nth(1).check();
check('book: splitting by income asks what each of you is paid', await until(async () => (await dash.locator('.bb-people tbody tr', { hasText: 'Utbetalt i måneden' }).count()) === 1, 2000));
await dash.locator('input[name="payBy"]').nth(0).check();
check('book: back to ownership, the pay row stays', await until(async () => (await dash.locator('.bb-people tbody tr', { hasText: 'Utbetalt i måneden' }).count()) === 1, 2000));
check('book: no standalone rate field', (await dash.locator('.bb-set-list', { hasText: 'Nedbetaling' }).count()) === 0);
const addOffer = async (bank, rate, years = '') => {
  const f = dash.locator('.bb-offer-form input');
  await f.nth(0).fill(bank);
  await f.nth(2).fill(rate);
  await f.nth(5).fill(years);
  await dash.locator('.bb-offer-form button[type=submit]').click();
  await dash.waitForTimeout(300);
};
await addOffer('Anslag', '4,9');
const first = (await offers()).offers[0];
check('book: a lone offer is the one in use', first?.bank === 'Anslag' && (await offers()).selected === first.id, JSON.stringify(await offers()));
check('book: lone offer shows as chosen', (await dash.locator('.bb-offer-table input[name=bb-offer]:checked').count()) === 1);
await page.bringToFront();
check('panel: cost shows once there is an offer', await until(async () => (await P('.bb-sum-amount').count()) === 1, 3000));
check('panel: ledger names the offer', await until(async () => (await P('.bb-ledger').innerText()).includes('Anslag · 4,90'), 3000));
const taxNote = P('.bb-sum-sub .bb-tip-dotted');
check('panel: "etter rentefradrag" has a note with your numbers', /22 %/.test((await taxNote.getAttribute('data-bb-tip').catch(() => '')) || '') && /Tilbake i lavere skatt\t−[\d\s\u00a0]+kr/.test((await taxNote.getAttribute('data-bb-tip-rows').catch(() => '')) || ''));
check('panel: the ledger has no share of income', !/av inntekten/.test(await P('.bb-ledger').innerText()));
check('panel: together, the monthly cost is split per person', await until(async () => /Du .*· Den andre/.test(await P('.bb-sum-split').innerText().catch(() => '')), 3000));
await P('.bb-ledger .bb-whatis').first().click();
check('panel: "?" in the ledger opens a floating note', await until(async () => (await ui.loc('.bb-tip--pop.is-on', { host: '[data-boligbok="tips"]' }).count()) === 1));
await page.keyboard.press('Escape');
await dash.bringToFront();
await addOffer('Sbanken', '4,5', '25');
check('book: adding a second keeps the first in use', (await offers()).selected === first.id);
await dash.locator('.bb-offer-table tr', { hasText: 'Sbanken' }).locator('input[name=bb-offer]').check();
await dash.waitForTimeout(300);
const second = (await offers()).offers.find((o) => o.bank === 'Sbanken');
check('book: Bruk switches the offer in use', (await offers()).selected === second?.id);
// Each offer can lend its own amount; the chosen one sets the limit and the headline.
const sbRow = dash.locator('.bb-offer-table tr', { hasText: 'Sbanken' });
check('book: an offer without its own amount shows the general one', ((await sbRow.locator('button.bb-editable[data-bb-label="Lånebeløp"]').innerText()).replace(/\s/g, '')).includes('4200000'));
await sbRow.locator('button.bb-editable[data-bb-label="Lånebeløp"]').click();
await dash.waitForTimeout(200);
await dash.keyboard.press('Control+A');
await dash.keyboard.type('3900000');
await dash.keyboard.press('Enter');
await dash.waitForTimeout(300);
check('book: per-offer amount saved on that offer', (await offers()).offers.find((o) => o.bank === 'Sbanken')?.amount === 3900000 && (await offers()).amount === 4200000, JSON.stringify(await offers()));
check('book: headline follows the chosen offer', /3\s900\s000/.test(await borrow.innerText()) && (await borrow.innerText()).includes('fra Sbanken'), await borrow.innerText());
await dash.locator('.bb-offer-table tr', { hasText: 'Anslag' }).locator('input[name=bb-offer]').check();
await dash.waitForTimeout(300);
check('book: choosing an offer without an amount falls back to the general one', /4\s200\s000/.test(await borrow.innerText()) && (await borrow.innerText()).includes('ditt tall'), await borrow.innerText());
await sbRow.locator('input[name=bb-offer]').check();
await dash.waitForTimeout(300);
await page.bringToFront();
check('panel: follows the offer in use', await until(async () => (await P('.bb-ledger').innerText()).replace(/\u00a0/g, ' ').includes('Sbanken · 4,50 % · 25'), 3000), await P('.bb-ledger').innerText().catch(() => ''));
await dash.bringToFront();
await dash.locator('.bb-offer-table tr', { hasText: 'Sbanken' }).locator('button[aria-label="Slett lånetilbudet"]').click();
await dash.waitForTimeout(300);
check('book: removing the offer in use falls back to the other', (await offers()).selected === first.id && (await offers()).offers.length === 1);
await page.bringToFront();

await P('[data-bb-rule-out]').click();
await P('.bb-reason', { hasText: 'Beliggenhet' }).click();
await P('.bb-strike-form button[type=submit]').click();
check('panel: strike with reason', await until(async () => (await listing(LID))?.rejected?.reason === 'Beliggenhet'), JSON.stringify((await listing(LID))?.rejected));
await P('.bb-p-struck button').click();
check('panel: restore', await until(async () => !(await listing(LID))?.rejected));
await P('.bb-p-tools button[aria-label="Skjul panelet"]').click();
check('panel: tuck away shows ribbon', await until(async () => (await ui.loc('.bb-ribbon').count()) === 1));
await ui.loc('.bb-ribbon').click();
check('panel: ribbon reopens panel', await until(async () => (await ui.loc('.bb-panel').count()) === 1));
const pages = ctx.pages().length;
await P('.bb-p-tools button[aria-label]').nth(0).click();
check('panel: book button opens dashboard', await until(async () => ctx.pages().some((p) => p.url().includes('dashboard.html'))), `${pages} → ${ctx.pages().length} tabs`);

// Older versions stored rate, term and fee as settings: importing such a
// backup turns them into the offer in use. (The background does the same for
// stored settings on start; unit-tested in test/finance.test.ts.)
await dash.bringToFront();
await dash.goto(dash.url().replace(/#.*$/, '#settings'));
await dash.waitForTimeout(500);
const backup = { app: 'Funn', schemaVersion: 1, exportedAt: new Date().toISOString(), settings: { locale: 'nb', equity: 600000, ratePct: 4.4, years: 20, loanFeeMonthly: 75 }, offers: { amount: 0, offers: [] }, listings: [] };
await dash.locator('input[type=file]').setInputFiles({ name: 'old-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
const after = await until(async () => { const st = await store(); return st.offers?.offers?.some((o) => o.ratePct === 4.4) && st; }, 4000);
const migrated = after?.offers?.offers?.find((o) => o.ratePct === 4.4);
check('upgrade: old rate settings become the offer in use', migrated?.years === 20 && migrated.feeMonthly === 75 && migrated.bank === 'Mitt anslag' && after.offers.selected === migrated.id, JSON.stringify(after?.offers));
check('upgrade: old rate settings are not kept', !('ratePct' in (after?.settings ?? {})));

// Fit marks on search cards: over the borrowing limit, the month bar with
// what you have left, and one verdict when that is less than you wanted.
// The marks are always on: an "off" stored by an older version is ignored.
await dash.bringToFront();
await dash.goto(dash.url().replace(/#.*$/, '#money'));
await dash.waitForTimeout(500);
check('book: "Ønsker å ha til overs" field in Finances', (await dash.locator('.bb-set-row', { hasText: 'Ønsker å ha til overs' }).count()) === 1);
check('book: no pay yet shows a blank line, no "Ikke satt"', (await dash.locator('.bb-set-row', { hasText: 'Utbetalt i måneden' }).locator('button.bb-editable').getAttribute('data-empty')) === '' && !(await dash.locator('main').innerText()).includes('Ikke satt'));
const setS = (p) => sw.evaluate(async (p) => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, ...p } }); }, p);
const setO = (p) => sw.evaluate(async (p) => { const { offers } = await chrome.storage.local.get('offers'); await chrome.storage.local.set({ offers: { ...offers, ...p } }); }, p);
// What the bank lends is given (3 mill.): an example loan never marks a home (welcome.mjs).
await setO({ amount: 3000000 });
await setS({ together: false, equity: 400000, incomeMonthly: 0, leftMonthly: 0, budgetMonthly: 0 });
await page.bringToFront();
await go('https://www.finn.no/realestate/homes/search.html');
// Each card's money line: its mark (the words and the tip) and its month bar.
const cardStates = async () => {
  const out = [];
  for (let i = 0, n = await ui.hosts(CARD); i < n; i++) {
    const s = await ui.loc('.bb-card', { host: CARD, hostIndex: i }).evaluate((el) => {
      const mark = el.querySelector('.bb-card-limit');
      const bar = el.querySelector('.bb-mb');
      return {
        mark: !!mark,
        over: !!mark && mark.textContent.includes('Over det du kan kjøpe for'),
        equity: !!mark && mark.textContent.includes('For lite egenkapital'),
        tip: mark?.getAttribute('data-bb-tip') ?? '',
        bar: !!bar,
        muted: !!bar?.classList.contains('bb-mb--muted'),
        left: el.querySelector('.bb-card-left')?.textContent ?? '',
        verdict: !!el.querySelector('.bb-card-verdict'),
      };
    }).catch(() => null);
    if (s) out.push(s);
  }
  return out;
};
const limitMarks = await until(async () => (await ui.loc('.bb-card-limit', { host: CARD }).count()) || undefined, 4000);
check('card: homes over the borrowing limit get a pencil mark', limitMarks > 3, `${limitMarks} marked`);
check('card: no month bar before the pay is known', (await ui.loc('.bb-mb', { host: CARD }).count()) === 0);
// Homes within reach but short on equity get the same pencil mark with other
// words, and which home comes first on Finn varies, so look at every mark.
const marks = (await cardStates()).filter((s) => s.mark);
const overMarks = marks.filter((s) => s.over);
check('card: the mark says why', overMarks.length > 0 && marks.every((s) => s.over || s.equity), `${overMarks.length} over, ${marks.filter((s) => s.equity).length} short on equity, ${marks.filter((s) => !s.over && !s.equity).length} other`);
check('card: the over-limit tip speaks of what the bank lends', overMarks.length > 0 && overMarks.every((s) => s.tip.includes('over det banken låner')), `${overMarks.filter((s) => !s.tip.includes('over det banken låner')).length} of ${overMarks.length} without`);
// Over what you can buy for is then the one money verdict: the month bar goes
// grey and no "less than you wanted" line is added.
await setS({ incomeMonthly: 10000000, leftMonthly: 1000 });
const bars = (await until(async () => { const s = (await cardStates()).filter((x) => x.bar); return s.some((x) => x.over) && s.some((x) => !x.mark) ? s : undefined; }, 4000)) ?? [];
const barsOver = bars.filter((s) => s.over);
const barsRest = bars.filter((s) => !s.mark);
check('card: over what you can buy for, the month bar goes grey with no verdict', barsOver.length > 3 && barsOver.every((s) => s.muted && !s.verdict), `${barsOver.length} over, ${barsOver.filter((s) => !s.muted || s.verdict).length} wrong`);
check('card: other homes keep the coloured bar and say what is left', barsRest.length > 0 && barsRest.every((s) => !s.muted && /kr til overs/.test(s.left)), `${barsRest.length} others, ${barsRest.filter((s) => s.muted || !/kr til overs/.test(s.left)).length} wrong`);
await setO({ amount: 100000000 });
await setS({ equity: 50000000, incomeMonthly: 30000, leftMonthly: 29000 });
const tight = await until(async () => (await ui.loc('.bb-card-verdict--tight', { host: CARD }).count()) || undefined, 4000);
check('card: less left than wanted gets one amber line', tight > 3 && /Mindre igjen enn de [\d\s\u00a0]+kr du ønsket deg/.test(await ui.loc('.bb-card-verdict--tight', { host: CARD }).first().innerText()), `${tight} marked`);
check('card: limit mark gone when it fits', (await ui.loc('.bb-card-limit', { host: CARD }).count()) === 0);
await setS({ incomeMonthly: 10000000, leftMonthly: 1000 });
check('card: homes that fit get no verdict', await until(async () => (await ui.loc('.bb-card-verdict', { host: CARD }).count()) === 0, 4000));
await setS({ incomeMonthly: 30000, leftMonthly: 29000, markOverBudget: false, showCardCost: false, rejectedInResults: 'hide', keyboardSkim: false });
check('card: an old "off" for the budget mark is ignored', await until(async () => (await ui.loc('.bb-card-verdict--tight', { host: CARD }).count()) > 3, 4000));
check('card: monthly cost shows even with an old "off"', (await ui.loc('.bb-card-cost', { host: CARD }).count()) > 3);

// Seen and price-drop marks: open a listing, come back, and it says you looked
// at it; a followed home that got cheaper says by how much.
const seenId = await cardId(8);
const dropId = await cardId(9);
await sw.evaluate(async (id) => {
  const now = Date.now();
  await chrome.storage.local.set({ [`listing:${id}`]: { id, kind: 'buy', url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`, facts: { askingPrice: 99_000_000 }, note: '', tags: [], overrides: {}, addedAt: now, updatedAt: now, changes: [] } });
}, dropId);
await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${seenId}`);
check('panel: opening a listing is remembered for the seen mark', await until(async () => !!(await store()).opened?.[seenId], 6000));
await go('https://www.finn.no/realestate/homes/search.html');
const indexOf = async (id) => { for (let i = 0; i < 20; i++) if ((await cardId(i).catch(() => '')) === id) return i; return -1; };
const si = await indexOf(seenId);
const di = await indexOf(dropId);
check('card: a listing you opened says you looked at it', si >= 0 && (await until(async () => (await ui.loc('.bb-card-seen', { host: CARD, hostIndex: si }).innerText()).includes('Du så på den'), 4000)), `card ${si}`);
check('card: a followed home that got cheaper says by how much', di >= 0 && (await until(async () => /lavere enn da du lagret den/.test(await ui.loc('.bb-card-drop', { host: CARD, hostIndex: di }).innerText()), 4000)), `card ${di}`);
await setS({ markSeen: false, markPriceDrop: false });
await page.waitForTimeout(800);
check('card: seen and price-drop marks stay with an old "off"', (await ui.loc('.bb-card-seen', { host: CARD, hostIndex: si }).count()) === 1 && (await ui.loc('.bb-card-drop', { host: CARD, hostIndex: di }).count()) === 1);

// Settings has no search-result choices any more, and can make a new tag.
await dash.bringToFront();
await dash.goto(dash.url().replace(/#.*$/, '#settings'));
await dash.waitForTimeout(500);
check('settings: no search result choices', (await dash.locator('.bb-settings h2', { hasText: 'Søkeresultater' }).count()) === 0 && (await dash.locator('input[name="struck"]').count()) === 0);
await dash.locator('.bb-tag-admin .bb-tag-add').click();
await dash.locator('.bb-tag-admin-new input').fill('Nær skolen');
await dash.locator('.bb-tag-admin-new .bb-swatch[data-color="pink"]').click();
await dash.locator('.bb-tag-admin-new input').press('Enter');
const madeTag = await until(async () => (await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.tags)).find((t) => t.label === 'Nær skolen'), 4000);
check('settings: + Ny merkelapp makes a tag with its colour', madeTag?.color === 'pink', JSON.stringify(madeTag));
check('settings: the new tag is listed', (await dash.locator('.bb-tag-admin li .bb-mark', { hasText: 'Nær skolen' }).count()) === 1);

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(failed ? `${failed} FAILED` : 'all controls work');
await ctx.close();
process.exit(failed ? 1 : 0);
