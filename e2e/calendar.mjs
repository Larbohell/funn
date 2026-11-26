// "Add to calendar" everywhere, in the PRODUCTION build against live finn.no,
// with real mouse clicks: the calendar button on search cards (Finn's
// "Visning - 22. nov. kl. 13:30" text, no year, Norwegian time), the listing
// panel, the book's Homes and Compare tables, the viewing view in Homes (#viewings)
// with its one-file export, and the web calendar setting (Google/Outlook).
//
//   npm run build && node e2e/calendar.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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
  timezoneId: 'America/New_York', // times must still come out in Norwegian time
  acceptDownloads: true,
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
// The which-calendar question is e2e/calendar-ask.mjs; here the file is already chosen.
await sw.evaluate(() => chrome.storage.local.set({ settings: { calendarAsked: true, twinPhotos: 'two' } }));
const errors = [];
page.on('pageerror', (e) => errors.push(`${page.url().slice(0, 80)}: ${e.message.slice(0, 60)}`));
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
async function go(p, url) {
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  for (const f of p.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await p.waitForTimeout(1500);
}
const icsOf = async (download) => readFileSync(await download.path(), 'utf8');
const osloTime = (iso) => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).format(new Date(iso));
const icsStart = (s) => s.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z');

// ---------------- Search cards ----------------
await go(page, 'https://www.finn.no/realestate/homes/search.html?location=0.20061');
const CARD = '[data-boligbok="card"]';
const n = await ui.hosts(CARD);
check('card bars injected', n > 5, `${n} cards`);

// Find a card whose home has exactly one upcoming viewing (direct button)
// and one with several (picker).
let single, multi;
for (let i = 0; i < n && (single === undefined || multi === undefined); i++) {
  const kind = await ui.loc('[data-bb-cal]', { host: CARD, hostIndex: i }).getAttribute('data-bb-cal').catch(() => null);
  if (kind === 'ics' && single === undefined) single = i;
  if (kind === 'pick' && multi === undefined) multi = i;
}
check('card: calendar button on homes with a viewing', single !== undefined || multi !== undefined, `single=${single} multi=${multi}`);
const articleId = (i) => page.locator(`article:has(> ${CARD})`).nth(i).locator('a[href*="finnkode="]').first().getAttribute('href').then((h) => h.match(/finnkode=(\d+)/)[1]);
const pillText = (i) => page.locator(`article:has(> ${CARD})`).nth(i).locator('span:text-matches("^Visning", "i")').first().innerText().catch(() => null);

let sid;
if (single !== undefined) {
  sid = await articleId(single);
  const pill = await pillText(single);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), ui.loc('[data-bb-cal]', { host: CARD, hostIndex: single }).click()]);
  const ics = await icsOf(dl);
  check('card: downloads a calendar file', ics.startsWith('BEGIN:VCALENDAR') && /BEGIN:VEVENT[\s\S]*END:VEVENT/.test(ics), dl.suggestedFilename());
  const start = icsStart(ics.match(/DTSTART:(\S+)/)[1]);
  if (pill) {
    // "Visning - 22. nov. kl. 13:00" ↔ DTSTART in UTC, read back in Oslo time.
    // Finn writes "i dag" / "i morgen" instead of a date for the next two days.
    const rel = pill.match(/i (dag|morgen)\s*kl\.?\s*(\d{1,2})[:.](\d{2})/);
    const osloDay = (offset) => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', timeZone: 'Europe/Oslo' }).format(new Date(Date.now() + offset * 864e5));
    const [, d, hh, mm] = rel ? [, osloDay(rel[1] === 'dag' ? 0 : 1), rel[2], rel[3]] : pill.match(/(\d{1,2})\.\s*\S+\s*kl\.?\s*(\d{1,2})[:.](\d{2})/) ?? [];
    check('card: event time matches the card text in Norwegian time', osloTime(start).startsWith(`${d}.`) && osloTime(start).endsWith(`${hh.padStart(2, '0')}:${mm}`), `${pill} → ${osloTime(start)}`);
  }
  check('card: viewing in the future', new Date(start).getTime() > Date.now() - 3600e3, start);
  check('card: summary names the home', /SUMMARY:Visning: \S/.test(ics));
  const l = await until(() => listing(sid), 3000);
  check('card: home goes in the book', !!l);
  check('card: remembers the viewing is in the calendar', l?.calendar?.some((s) => new Date(s).getTime() === new Date(start).getTime()), JSON.stringify(l?.calendar));
  check('card: toast says what happened', (await ui.loc('.bb-toast').innerText().catch(() => '')).includes('Kalenderfilen er lastet ned'));
  check('card: button shows it is in the calendar', (await ui.loc('[data-bb-cal]', { host: CARD, hostIndex: single }).getAttribute('aria-pressed')) === 'true');
}

let mid;
if (multi !== undefined) {
  mid = await articleId(multi);
  await ui.loc('[data-bb-cal="pick"]', { host: CARD, hostIndex: multi }).click();
  const options = await ui.loc('.bb-pop .bb-cal-pick-btn').count();
  check('card: several viewings open a picker', options > 1, `${options} viewings`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), ui.loc('.bb-pop .bb-cal-pick-btn').nth(1).click()]);
  check('card: picked viewing downloads', (await icsOf(dl)).includes('BEGIN:VEVENT'));
  check('card: picker marks the one added', await until(async () => (await ui.loc('.bb-pop .bb-cal-pick-btn').nth(1).innerText()).includes('Du har lagt den i kalenderen')));
  await page.keyboard.press('Escape');
} else console.log('skip picker check: no card with several viewings on this search');

// ---------------- Listing panel ----------------
if (sid) {
  await go(page, `https://www.finn.no/realestate/homes/ad.html?finnkode=${sid}`);
  const btn = ui.loc('.bb-panel .bb-viewing [data-bb-cal]');
  // The panel renders once the listing's facts are read, which can take a few seconds on a slow page.
  check('panel: calendar button', await until(async () => (await btn.count()) === 1, 10000), `${await btn.count()} buttons`);
  if (await btn.count()) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), btn.click()]);
    const ics = await icsOf(dl);
    check('panel: file has end time from the listing page', /DTEND:\d{8}T\d{6}Z/.test(ics));
  }
}

// ---------------- The book ----------------
const book = await ctx.newPage();
book.on('pageerror', (e) => errors.push(`book: ${e.message}`));
await book.goto(`chrome-extension://${extId}/dashboard.html#viewings`);
await book.waitForTimeout(800);
check('plan: no Visninger tab of its own; Boliger is the current tab', (await book.locator('.bb-nav a[href="#viewings"]').count()) === 0 && (await book.locator('.bb-nav a[aria-current="page"]').innerText()).trim() === 'Boliger');
check('plan: old #viewings link opens the Visninger view inside Boliger', (await book.locator('[data-bb-view="viewings"][aria-pressed="true"]').count()) === 1);
check('plan: keeps the Boliger columns', (await book.locator('.bb-table thead').innerText()).includes('Per mnd.') && (await book.locator('.bb-table thead').innerText()).includes('Notat'));
check('plan: day headings say how far away in words', /^(I dag|I morgen|Om \S+ (dager|uker))/.test((await book.locator('.bb-plan-day-name').first().innerText()).trim()), await book.locator('.bb-plan-day-name').first().innerText());
const items = await book.locator('[data-bb-plan-item]').count();
check('plan: lists upcoming viewings', items >= (sid ? 1 : 0) && items > 0, `${items} viewings`);
check('plan: grouped by day under a date heading', (await book.locator('.bb-plan-date').count()) > 0 && /\d/.test(await book.locator('.bb-plan-date').first().innerText()));
if (sid) {
  const row = book.locator(`[data-bb-plan-item="${sid}"]`).first();
  check('plan: shows the user added it to the calendar', (await row.locator('[data-bb-cal].is-added').count()) > 0);
}
const [all] = await Promise.all([book.waitForEvent('download', { timeout: 8000 }), book.locator('[data-bb-plan="export-all"]').click()]);
const allIcs = await icsOf(all);
check('plan: one file holds every viewing', (allIcs.match(/BEGIN:VEVENT/g) ?? []).length === items, `${(allIcs.match(/BEGIN:VEVENT/g) ?? []).length} of ${items}`);

// Clash: give two homes in the book the same viewing time.
const ids = Object.keys(await store()).filter((k) => k.startsWith('listing:')).map((k) => k.slice(8));
if (ids.length >= 2) {
  const when = new Date(Date.now() + 3 * 864e5);
  when.setUTCHours(11, 0, 0, 0);
  await sw.evaluate(async ([a, b, iso]) => {
    for (const id of [a, b]) {
      const k = `listing:${id}`;
      const l = (await chrome.storage.local.get(k))[k];
      l.facts.viewings = [...(l.facts.viewings ?? []), { start: iso }];
      delete l.rejected;
      await chrome.storage.local.set({ [k]: l });
    }
  }, [ids[0], ids[1], when.toISOString()]);
  await book.waitForTimeout(500);
  check('plan: clashing viewings are pointed out', (await book.locator('.bb-plan-note--clash').count()) >= 2, await book.locator('.bb-plan-note--clash').first().innerText().catch(() => 'none'));
}

// Back to the list with a real click on the view switch.
await book.locator('[data-bb-view="list"]').click();
await book.waitForTimeout(500);
check('plan: Liste switches back to the plain list', book.url().endsWith('#homes') && (await book.locator('[data-bb-plan-item]').count()) === 0 && (await book.locator('.bb-table thead').innerText()).includes('Visning'));

// Homes and Compare tables
await book.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await book.waitForTimeout(800);
const homeBtn = book.locator('.bb-viewing-cell [data-bb-cal]').first();
check('homes: calendar button in the viewing column', (await homeBtn.count()) > 0);
if (await homeBtn.count()) {
  const [dl] = await Promise.all([book.waitForEvent('download', { timeout: 8000 }), homeBtn.click()]);
  check('homes: downloads a calendar file', (await icsOf(dl)).includes('BEGIN:VEVENT'));
}
if (ids.length >= 2) {
  await book.goto(`chrome-extension://${extId}/dashboard.html#compare=${ids[0]},${ids[1]}`);
  await book.waitForTimeout(800);
  check('compare: calendar button next to the viewing', (await book.locator('.bb-viewing-cell [data-bb-cal]').count()) >= 1);
}

// Setting: open Google Calendar instead of downloading a file
await book.goto(`chrome-extension://${extId}/dashboard.html#settings`);
await book.waitForTimeout(500);
await book.locator('label:has-text("Åpne Google Kalender") input').click();
check('settings: calendar choice saves', await until(async () => (await store()).settings?.calendarLink === 'google'));
check('settings: no "we send nothing there" line (removed, Lars 2026-11-23)', !(await book.locator('.bb-settings').innerText()).includes('sender ingenting'));
await book.goto(`chrome-extension://${extId}/dashboard.html#viewings`);
await book.waitForTimeout(500);
const link = book.locator('[data-bb-plan-item] a[data-bb-cal="google"]').first();
const href = await link.getAttribute('href');
const u = new URL(href);
check('plan: Google link carries the event', u.host === 'calendar.google.com' && /^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/.test(u.searchParams.get('dates') ?? '') && (u.searchParams.get('text') ?? '').startsWith('Visning:'), href.slice(0, 120));
const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), link.click()]);
check('plan: Google link opens a new tab', !!tab, tab?.url());
await tab?.close();

if (single !== undefined) {
  await page.bringToFront();
  await go(page, 'https://www.finn.no/realestate/homes/search.html?location=0.20061');
  let gi;
  for (let i = 0; i < (await ui.hosts(CARD)) && gi === undefined; i++) {
    if ((await ui.loc('[data-bb-cal]', { host: CARD, hostIndex: i }).getAttribute('data-bb-cal').catch(() => null)) === 'google') gi = i;
  }
  check('card: with Google chosen the button is a Google Calendar link', gi !== undefined);
  if (gi !== undefined) {
    const [tab2] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), ui.loc('[data-bb-cal]', { host: CARD, hostIndex: gi }).click()]);
    check('card: Google link opens in a new tab, not on Finn', !!tab2 && page.url().includes('finn.no/realestate/homes/search'), tab2?.url().slice(0, 60));
  }
}

// Finn's own listing page throws React #418 (hydration text mismatch) in any
// time zone but Norway's, with or without the extension: not ours.
const ours = errors.filter((e) => !e.includes('#418'));
check('no page errors', ours.length === 0, ours.join(' | '));
console.log(failed ? `${failed} FAILED` : 'calendar works everywhere');
await ctx.close();
process.exit(failed ? 1 : 0);
