// The overnight polish of 23–24 Nov 2026, checked in the PRODUCTION build
// with real clicks against live finn.no: the watch question on rentals asks
// about the rent (panel and search toast), the card note's "Lagret" sits
// inside the sheet, a cheaper rental says the rent dropped, Boliger shows no
// "off" line under an unanswered question, and the trimmed copy in Finances,
// Visninger, Settings, the calendar toast and the empty overview.
//
//   npm run build && node e2e/overnight.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { seedBook } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${String(detail).slice(0, 240)})` : ''}`);
};
const answered = { guideDone: true, twinPhotos: 'two', calendarAsked: true };

async function launch(settings, { finn = true } = {}) {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
    viewport: { width: 1440, height: 900 },
    locale: 'nb-NO',
    timezoneId: 'Europe/Oslo',
    acceptDownloads: true,
  });
  if (!finn) await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no|finn\.no/, (r) => r.abort());
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const D = `chrome-extension://${new URL(sw.url()).host}/dashboard.html`;
  await new Promise((r) => setTimeout(r, 1000));
  for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
  await sw.evaluate(async (s) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({ settings: s });
  }, settings);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  return { ctx, sw, D, page, store: () => sw.evaluate(() => chrome.storage.local.get(null)) };
}
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 120));
  }
}
async function go(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) {
      await b.first().click().catch(() => {});
      break;
    }
  }
  await page.waitForTimeout(1200);
}
const LETTINGS = 'https://www.finn.no/realestate/lettings/search.html?location=0.20061';
const search = await (await fetch(LETTINGS, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const rentalId = [...new Set([...search.matchAll(/finnkode=(\d{8,})/g)].map((m) => m[1]))][2];
const CARD = '[data-boligbok="card"]';

// 1a. Rental listing: the panel's first-save question is about the rent.
{
  const { ctx, page, store } = await launch(answered);
  const ui = await closedUI(page);
  await go(page, `https://www.finn.no/realestate/lettings/ad.html?finnkode=${rentalId}`);
  await ui.loc('.bb-panel [data-bb-save]').click();
  check('rental listing: saved from the panel', await until(async () => (await store())[`listing:${rentalId}`]?.kind === 'rent'));
  const q = await until(async () => ((await ui.loc('.bb-watch-ask').count()) ? await ui.loc('.bb-watch-ask p').innerText() : ''));
  check('rental listing: the watch question asks about the rent', /husleia/.test(q ?? '') && !/pris og salg|solgt/.test(q ?? ''), q);
  await ctx.close();
}

// 1b + 7. Rental search: the toast asks about the rent; a cheaper rental says the rent dropped.
{
  const { ctx, sw, page, store } = await launch(answered);
  const ui = await closedUI(page);
  await go(page, LETTINGS);
  const cardId = (i) => page.locator(`article:has(> ${CARD})`).nth(i).locator('a[href*="finnkode="]').first().getAttribute('href').then((h) => h.match(/finnkode=(\d+)/)[1]);
  const id = await cardId(1);
  await page.locator(`article:has(> ${CARD})`).nth(1).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await ui.loc('.bb-card', { host: CARD, hostIndex: 1 }).loc('button[data-bb-save]').click();
  check('rental search: saved from the card', await until(async () => !!(await store())[`listing:${id}`]));
  const toast = await until(async () => ((await ui.loc('.bb-watch-ask--toast').count()) ? await ui.loc('.bb-watch-ask--toast p').innerText() : ''));
  check('rental search: the toast asks about the rent', /husleia/.test(toast ?? ''), toast);
  // Saved at a higher rent than the card shows now.
  await sw.evaluate(async (id) => {
    const key = `listing:${id}`;
    const l = (await chrome.storage.local.get(key))[key];
    await chrome.storage.local.set({ [key]: { ...l, facts: { ...l.facts, rentMonthly: 99_000 }, changes: [] } });
  }, id);
  await page.waitForTimeout(800);
  const drop = ui.loc('.bb-card-drop', { host: CARD, hostIndex: 1 });
  const dropText = (await until(async () => ((await drop.count()) ? await drop.innerText() : ''))) ?? '';
  check('rental card: the drop says "lagret"', dropText.includes('lavere enn da du lagret den'), dropText);
  const tip = (await drop.count()) ? await drop.getAttribute('data-bb-tip') : '';
  check('rental card: its note says the rent dropped', /^Husleia har gått ned/.test(tip ?? ''), tip);
  await ctx.close();
}

// 2. Search-card note sheet: "Lagret" inside the sheet.
{
  const { ctx, page } = await launch(answered);
  const ui = await closedUI(page);
  await go(page, 'https://www.finn.no/realestate/homes/search.html?location=0.20061');
  await page.locator(`article:has(> ${CARD})`).nth(1).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await ui.loc('.bb-card', { host: CARD, hostIndex: 1 }).loc('button[aria-label="Notat"]').click();
  await page.waitForTimeout(400);
  await page.keyboard.type('Fin utsikt');
  const saved = ui.loc('.bb-pop--note .bb-saved');
  await until(async () => (await saved.count()) > 0, 3000);
  await page.waitForTimeout(1200);
  const s = await saved.boundingBox();
  const sheet = await ui.loc('.bb-pop--note').boundingBox();
  check('card note: "Lagret" sits inside the sheet', !!s && !!sheet && s.y >= sheet.y && s.y + s.height <= sheet.y + sheet.height && s.x >= sheet.x, JSON.stringify({ s, sheet }));
  if (s && sheet) await page.screenshot({ path: resolve(process.env.SHOTS ?? '/tmp', 'card-note-saved.png'), clip: { x: sheet.x - 10, y: sheet.y - 10, width: sheet.width + 20, height: Math.min(sheet.height + 20, 300) } });
  await ctx.close();
}

// 3–6, 8–10. The book.
{
  const { ctx, sw, D, page } = await launch({ ...answered, aim: 'buy' }, { finn: false });
  const open = async (hash) => {
    await page.goto('about:blank');
    await page.goto(`${D}#${hash}`);
    await page.waitForTimeout(800);
  };
  const main = () => page.locator('main').innerText();

  // 10. Empty overview.
  await open('homes');
  const intro = await page.locator('.bb-empty p').first().innerText();
  check('empty overview: the intro is one sentence', (intro.trim().endsWith('.') && !/\.\s/.test(intro.trim())), intro);

  // 3. Unanswered watch question: no "off" line; answered no: the line is back.
  await sw.evaluate(seedBook, [8]);
  await open('homes');
  check('Boliger, question unanswered: no "slått av" line', !(await main()).includes('Automatisk sjekk er slått av'));
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, autoCheckAsked: true, autoCheck: false } });
  });
  await open('homes');
  check('Boliger, answered no: the "slått av" line shows', (await main()).includes('Automatisk sjekk er slått av'));

  // 6. Calendar-file toast from the homes table.
  const cal = page.locator('.bb-table button[aria-label*="kalender" i]').first();
  if (await cal.count()) {
    const dl = page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
    await cal.click();
    await dl;
    const toast = await until(async () => ((await page.locator('.bb-toast').count()) ? await page.locator('.bb-toast').innerText() : ''));
    check('calendar file toast: no Google/Outlook sentence', /Kalenderfilen er lastet ned/.test(toast ?? '') && !/Google|Outlook/.test(toast ?? ''), toast);
  } else check('calendar file toast: a calendar button in the table', false, 'none found');

  // 5. Visninger: no hint under the download-all button.
  await open('viewings');
  const exportBtn = page.getByRole('button', { name: /som én kalenderfil/ });
  check('Visninger: download-all button', (await exportBtn.count()) === 1);
  check('Visninger: no hint under it', !/Åpne filen, så legger kalenderen/.test(await main()));

  // 4. Økonomi.
  await sw.evaluate(async () => {
    await chrome.storage.local.set({ offers: { amount: 3000000, offers: [{ id: 'a', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }, { id: 'b', bank: 'Nordea', ratePct: 5.1, years: 25, feeMonthly: 60, setupFee: 0 }], selected: 'a' } });
  });
  await open('money');
  const money = await main();
  const lede = await page.locator('#money-own, .bb-money-own, h2:has-text("Pengene dine") + p').first().innerText().catch(() => '');
  check('Pengene dine: the hint is one sentence', lede.trim() === 'Det du selv legger i kjøpet, og hvordan måneden din ser ut.', lede);
  check('Lånetilbud: no claim about other comparison sites', !money.includes('sammenlign lån'));
  check('Lånetilbud: no footnote under the table', !money.includes('Kostnad over lånetiden er alle renter'));
  check('Lånetilbud: Finansportalen is still explained', money.includes('Finansportalen drives av Forbrukerrådet'));

  // 9. Renting together, equal split: name labels.
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, aim: 'rent', together: true, rentPayBy: 'equal' } });
  });
  await open('money');
  const rentMoney = await main();
  // With a pay row the names sit in the table header, named for screen readers.
  const nameLabels = await page.locator('.bb-buyers input').evaluateAll((es) => es.map((e) => e.getAttribute('aria-label') ?? e.closest('label')?.innerText ?? ''));
  check('renting together: "Ditt fornavn" and "Den andres fornavn"', nameLabels.some((l) => l.includes('Ditt fornavn')) && nameLabels.some((l) => l.includes('Den andres')) && !rentMoney.includes('Navnet til den andre'), nameLabels.join(' | '));

  // 8. Settings: "Outlook-appen".
  await open('settings');
  const settingsText = await main();
  check('Settings: calendar file says "Outlook-appen"', settingsText.includes('Apple Kalender, Outlook-appen og de fleste andre'));

  // English spot checks.
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, locale: 'en', aim: 'buy', together: false } });
  });
  await open('money');
  const en = await main();
  check('en: Finances trimmed too', !en.includes('compare loans') && !en.includes('Interest, repayment period and loan fee come from'));
  await open('settings');
  check('en: "the Outlook app"', (await main()).includes('the Outlook app'));
  await ctx.close();
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
