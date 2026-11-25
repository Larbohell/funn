// The samboeravtale, in the PRODUCTION build with real clicks: it opens from
// Finances, reuses names, equity, shares, the split, the bank and the home,
// asks only what is missing, lets you search saved homes or type one in,
// writes names back to Finances, and saves a PDF made in the browser without
// any request leaving the computer.
//
//   npm run build && node e2e/agreement.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  acceptDownloads: true,
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

const D = `chrome-extension://${extId}/dashboard.html`;
const dash = await ctx.newPage();
const errors = [];
dash.on('pageerror', (e) => errors.push(e.message));
const outside = [];
dash.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('chrome-extension://') && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
});
const now = Date.now();
const listing = (id, address, price, own, extra = {}) => ({
  id,
  kind: 'buy',
  url: `https://www.finn.no/${id}`,
  facts: { address, city: 'Oslo', postalCode: '0560', localArea: 'Grünerløkka', askingPrice: price, salesCosts: Math.round(price * 0.025) + 1350, ownershipType: own, ...extra },
  note: '',
  tags: [],
  overrides: {},
  addedAt: now,
  updatedAt: now - Number(id.slice(-2)),
  changes: [],
});
const seed = {
  settings: { together: true, myName: 'Kari', partner: { name: 'Ola', equity: 200000, incomeMonthly: 0 }, equity: 600000, ownershipPct: 50, payBy: 'equal', guideDone: true },
  offers: { amount: 0, offers: [{ id: 'x', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'x' },
};
for (let i = 0; i < 9; i++) seed[`listing:1000000${10 + i}`] = listing(`1000000${10 + i}`, `Testveien ${i + 1}`, 3_000_000 + i * 100_000, 'Eier (Selveier)');
seed['listing:100000099'] = listing('100000099', 'Sannergata 3', 3_600_000, 'Andel', { sharedDebt: 850000 });
await dash.goto(D);
await dash.evaluate(async (s) => {
  await chrome.storage.local.clear();
  await chrome.storage.local.set(s);
}, seed);
const store = () => dash.evaluate(() => chrome.storage.local.get(null));
const next = () => dash.locator('.bb-guide-nav button[type=submit]').click().then(() => dash.waitForTimeout(300));
const question = () => dash.locator('.bb-guide-step h2').innerText();
const paper = async () => (await dash.locator('.bb-deal-side .bb-paper').innerText()).replace(/\u00a0/g, ' ');

// --- Entry from Finances ---------------------------------------------------
await dash.goto(`${D}#money`);
await dash.reload();
await dash.waitForTimeout(800);
const entry = dash.getByRole('link', { name: 'Lag den enkelt her.' });
check('Finances links to the agreement when buying together', (await entry.count()) === 1);
await entry.click();
await dash.waitForTimeout(500);
check('the link opens the agreement', dash.url().endsWith('#agreement') && (await question()).includes('samboeravtale'), await question());
check('Økonomi stays marked in the menu', (await dash.locator('.bb-nav a[aria-current=page]').innerText()) === 'Økonomi');
await next();

// --- Pick the home ---------------------------------------------------------
check('asks which home they bought', (await question()).includes('Hvilken bolig kjøpte dere'));
check('lists only homes for sale', (await dash.locator('.bb-deal-home').count()) === 10);
check('Neste waits for a home', await dash.locator('.bb-guide-nav button[type=submit]').isDisabled());
await dash.getByLabel('Søk blant boligene dine').fill('sanner');
check('search narrows the list', (await dash.locator('.bb-deal-home').count()) === 1);
await dash.locator('.bb-deal-home').first().click();
check('the home is chosen', (await dash.locator('.bb-deal-home[aria-checked=true]').count()) === 1);
check('the preview shows the address', (await paper()).includes('Sannergata 3, 0560 Oslo'));
check('congratulates them on the home, by name', (await dash.locator('.bb-deal-congrats').innerText()).startsWith('Gratulerer med Sannergata 3, Kari og Ola!'), await dash.locator('.bb-deal-congrats').innerText());
// The paste fallback refuses what isn't a Finn link, without fetching anything.
await dash.getByRole('button', { name: 'Lim inn lenken fra Finn' }).click();
await dash.getByLabel('Lenken til annonsen, eller finnkoden').fill('https://example.com/123456789');
await dash.getByRole('button', { name: 'Hent boligen' }).click();
check('a foreign link is refused', (await dash.locator('.bb-deal-warn').count()) === 1);
check('and nothing was fetched for it', !outside.some((u) => u.includes('example.com')));
// Manual entry for a home not on Finn.
await dash.getByRole('button', { name: 'Skriv inn selv' }).click();
await dash.getByLabel('Adresse').fill('Hytteveien 4');
await dash.getByLabel('Sted').fill('Lillehammer');
check('a typed home replaces the chosen one', (await paper()).includes('Hytteveien 4'));
await dash.getByLabel('Borettslag').check();
await dash.getByLabel('Selveier').check();
// Back to the saved co-op for the rest.
await dash.getByLabel('Søk blant boligene dine').fill('sanner');
await dash.locator('.bb-deal-home').first().click();
await next();

// --- Who you are -----------------------------------------------------------
check('asks who they are', (await question()).includes('Hvem er dere'));
check('names come from Finances', (await dash.getByLabel('Fullt navn').first().inputValue()) === 'Kari');
await dash.getByLabel('Fullt navn').first().fill('Kari Nordmann');
await dash.getByLabel('Født').first().fill('01.02.1990');
await dash.getByLabel('Født').nth(1).fill('03.04.1991');
await dash.getByLabel('Ja', { exact: true }).check();
await next();
check('the full name is written back to Finances', (await store()).settings.myName === 'Kari Nordmann');

// --- Purchase --------------------------------------------------------------
check('asks what they paid, by address', (await question()).includes('Sannergata 3'));
check('price comes from the listing', (await dash.getByLabel('Kjøpesum, kr').inputValue()).replace(/\s/g, '') === '3600000');
check('co-op asks the shared debt too', (await dash.getByLabel('Andel av fellesgjeld, kr').inputValue()).replace(/\s/g, '') === '850000');
await dash.getByLabel('Kjøpesum, kr').fill('');
await dash.getByLabel('Kjøpesum, kr').pressSequentially('3550000');
await dash.getByLabel('Dere overtok').fill('2027-03-01');
await next();
check('co-op asks for the share, not the land register', (await question()).includes('andel') && (await dash.getByLabel('Andelsnummer').count()) === 1);
await dash.getByLabel('Borettslaget').fill('Sannergata Borettslag');
await next();

// --- Equity ----------------------------------------------------------------
check('equity comes from Finances', (await dash.getByLabel('Kari Nordmann, kr').inputValue()).replace(/\s/g, '') === '600000');
await dash.getByRole('button', { name: 'Hvorfor spør vi om dette?' }).click();
check('the family question explains why it asks, in a floating note', (await dash.locator('.bb-tip--pop.is-on').innerText()).includes('egenkapital'));
await dash.keyboard.press('Escape');
await dash.getByLabel('Ja, en gave').first().check();
await dash.getByLabel('Gaven, kr').pressSequentially('300000');
await dash.getByLabel('Fra hvem').fill('mamma og pappa');
await next();

// --- Loan ------------------------------------------------------------------
check('loan is price + costs − equity', (await dash.getByLabel('Lånet, kr').inputValue()).replace(/\s/g, '') === String(3550000 + Math.round(3600000 * 0.025) + 1350 - 800000), await dash.getByLabel('Lånet, kr').inputValue());
check('bank comes from the loan offer', (await dash.getByLabel('Bank').inputValue()) === 'DNB');
await next();

// --- Shares ----------------------------------------------------------------
check('shares start from Finances', (await dash.locator('#bb-deal-own').inputValue()) === '50');
check('unequal equity asks about paying it back first', (await dash.getByLabel('Hver får egenkapitalen sin tilbake først, og resten deles').count()) === 1);
check('the worked example is in the preview', (await paper()).includes('Eksempel:'));
await dash.getByRole('button', { name: /Eie etter egenkapitalen/ }).click();
await dash.waitForTimeout(200);
check('owning by the equity removes the question', (await dash.getByLabel('Hver får egenkapitalen sin tilbake først, og resten deles').count()) === 0 && (await dash.locator('#bb-deal-own').inputValue()) === '75');
await next();

// --- Costs -----------------------------------------------------------------
check('equal split from Finances is chosen', await dash.getByLabel('Likt').isChecked());
await dash.getByLabel(/Etter eierandelene/).check();
await dash.waitForTimeout(200);
check('the preview follows the split', (await paper()).includes('Kari Nordmann 75 % og Ola 25 %'));
await next();

// --- Breakup ---------------------------------------------------------------
check('asks who takes over', (await question()).includes('hvem får overta'));
await dash.getByLabel('Ola får velge først').check();
check('the usual three months is said plainly', (await dash.locator('.bb-deal-deadline').innerText()).includes('tre måneder') && (await dash.getByLabel('seks måneder').count()) === 0);
await dash.getByRole('button', { name: 'Vil dere ha en annen frist?' }).click();
await dash.getByLabel('seks måneder').check();
await next();

// --- Review and PDF --------------------------------------------------------
const full = (await dash.locator('.bb-paper--full').innerText()).replace(/\u00a0/g, ' ');
check('review shows the whole agreement', full.includes('§ 11') && full.includes('Vedlegg: Senere innskudd'));
check('the answers are in it', ['Kari Nordmann', '01.02.1990', 'Sannergata Borettslag', 'mamma og pappa', 'Vi har barn sammen', 'Ola første rett', 'seks måneder', '1. mars 2027'].every((s) => full.includes(s)));
check('co-op wording', full.includes('fellesgjelden') && !full.includes('Gnr.'));
check('blank lines are counted', /linjer står tomme/.test(await dash.locator('.bb-deal-review > .bb-explain').innerText()));
await dash.locator('.bb-paper-block.is-editable').filter({ has: dash.locator('h4', { hasText: '§ 4 Lånet' }) }).first().click();
check('clicking a part opens its question', (await question()).includes('lånte dere'));
for (let i = 0; i < 4; i++) await next();
await dash.getByRole('button', { name: 'English' }).click();
check('English version', (await dash.locator('.bb-paper--full').innerText()).includes('Cohabitation agreement'));
await dash.getByRole('button', { name: 'Norsk' }).click();
const before = outside.length;
const [dl] = await Promise.all([dash.waitForEvent('download'), dash.getByRole('button', { name: 'Last ned PDF' }).click()]);
const file = resolve(tmpdir(), 'funn-agreement.pdf');
await dl.saveAs(file);
const pdf = readFileSync(file, 'latin1');
check('a PDF is saved', pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF'), dl.suggestedFilename());
check('named after the home', dl.suggestedFilename() === 'samboeravtale-sannergata-3.pdf');
check('it has the names', pdf.includes('(Kari Nordmann)') && pdf.includes('Ola'));
check('making it sent nothing anywhere', outside.length === before, outside.slice(before).join(', '));
check('answers are kept', (await store()).agreement?.stays === 'b');
check('no page errors', errors.length === 0, errors.join(' | '));
check('no requests left the computer apart from Finn images', outside.every((u) => u.startsWith('https://images.finncdn.no/')), outside.join(', '));

await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
