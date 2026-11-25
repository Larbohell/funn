// The samboeravtale against LIVE Finn, in the PRODUCTION build with real
// clicks and keys: pasting a link (full URL, Finn code, short link) reads that
// one page and nothing else, the flow works by keyboard alone, both PDFs come
// out, and every step fits dark mode and narrow windows without sideways
// scroll. Screenshots land in $SHOTS (default: the temp folder).
//
//   npm run build && node e2e/agreement-live.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = resolve(process.env.SHOTS ?? resolve(tmpdir(), 'funn-agreement-live'));
mkdirSync(SHOTS, { recursive: true });

// A live listing for sale in Oslo, found the way a person would.
const search = await (await fetch('https://www.finn.no/realestate/homes/search.html?location=0.20061', { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const live = [...new Set([...search.matchAll(/finnkode=(\d{8,})/g)].map((m) => m[1]))][3];
if (!live) throw new Error('no live listing found');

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
dash.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 404') && errors.push(m.text()));
const outside = [];
// Requests from the page AND from the service worker.
ctx.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('chrome-extension://') && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
});
await dash.goto(D);
await dash.evaluate(async () => {
  await chrome.storage.local.clear();
  await chrome.storage.local.set({
    settings: { together: true, myName: 'Åse Ødegård', partner: { name: 'Bjørn Ærø', equity: 250000, incomeMonthly: 0 }, equity: 500000, ownershipPct: 50, payBy: 'equal', guideDone: true },
    offers: { amount: 0, offers: [{ id: 'x', bank: 'Sparebanken Øst', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'x' },
  });
});
const next = () => dash.locator('.bb-guide-nav button[type=submit]').click().then(() => dash.waitForTimeout(300));
const question = () => dash.locator('.bb-guide-step h2').innerText();
const paper = async () => (await dash.locator('.bb-deal-side .bb-paper').innerText()).replace(/ /g, ' ');
const sideways = () => dash.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

await dash.goto(`${D}#agreement`);
await dash.waitForTimeout(600);
await next();

// --- No saved homes: paste a live link --------------------------------------
check('with no saved homes it says so', (await dash.locator('.bb-deal-other').innerText()).includes('ikke lagret den ennå'));
await dash.getByRole('button', { name: 'Lim inn lenken fra Finn' }).click();
const field = dash.getByLabel('Lenken til annonsen, eller finnkoden');
const variants = [
  ['full link', `https://www.finn.no/realestate/homes/ad.html?finnkode=${live}`],
  ['Finn code alone', live],
  ['short link', `https://www.finn.no/${live}`],
  ['link without www', `https://finn.no/realestate/homes/ad.html?finnkode=${live}`],
  ['link with spaces around', `  https://www.finn.no/realestate/homes/ad.html?finnkode=${live}&utm_source=x  `],
];
let address = '';
for (const [name, v] of variants) {
  await dash.evaluate(() => chrome.storage.local.set({ agreement: {} }));
  await dash.waitForTimeout(150);
  const before = outside.length;
  await field.fill(v);
  await field.press('Enter');
  await dash.locator('.bb-deal-picked, .bb-deal-warn').first().waitFor({ timeout: 25000 }).catch(() => {});
  const picked = (await dash.locator('.bb-deal-picked').count()) ? await dash.locator('.bb-deal-picked').innerText() : '';
  const sent = outside.slice(before);
  if (!address) address = picked.split(',')[0];
  check(`paste ${name}: the home is filled in`, !!picked && (await paper()).includes(picked.split(',')[0]), picked || (await dash.locator('.bb-deal-warn').innerText().catch(() => 'nothing')));
  check(`paste ${name}: only that one Finn page was read`, sent.length >= 1 && sent.every((u) => u.startsWith('https://www.finn.no/') && u.includes(live)), sent.join(', '));
}
const reg = await dash.evaluate(() => chrome.storage.local.get('agreement').then((r) => r.agreement));
check('the pasted page fills the land register or co-op numbers', !!(reg.gnr && reg.kommune && /^\d{4}$/.test(reg.kommune)) || !!(reg.company && reg.orgNo), JSON.stringify({ g: reg.gnr, b: reg.bnr, n: reg.snr, k: reg.kommune, c: reg.company, s: reg.shareNo, o: reg.orgNo }));
check('Neste is open once a home is chosen', await dash.locator('.bb-guide-nav button[type=submit]').isEnabled());
const before = outside.length;
await field.fill('https://www.finn.no/realestate/homes/ad.html?finnkode=99999999999');
await dash.getByRole('button', { name: 'Hent boligen' }).click();
await dash.locator('.bb-deal-warn').waitFor({ timeout: 25000 }).catch(() => {});
check('a listing that does not exist says so kindly', (await dash.locator('.bb-deal-warn').innerText().catch(() => '')).includes('Fant ikke annonsen'));
check('and the home chosen before stays', (await paper()).includes(address), address);
check('that try read only Finn', outside.slice(before).every((u) => u.startsWith('https://www.finn.no/')));
await dash.screenshot({ path: resolve(SHOTS, 'home-link-light.png'), fullPage: true });

// --- Keyboard only from here to the PDF ------------------------------------
await dash.locator('.bb-guide-nav button[type=submit]').focus();
await dash.keyboard.press('Enter');
await dash.waitForTimeout(300);
check('Enter on Neste goes to who you are', (await question()).includes('Hvem er dere'));
check('names come from Finances with æøå', (await dash.getByLabel('Fullt navn').first().inputValue()) === 'Åse Ødegård');
await dash.getByLabel('Født').first().focus();
await dash.keyboard.type('01.02.1990');
await dash.keyboard.press('Tab');
await dash.keyboard.press('Tab');
await dash.keyboard.type('03.04.1991');
check('Tab moves from one birth date to the next', (await dash.getByLabel('Født').nth(1).inputValue()) === '03.04.1991');
await dash.keyboard.press('Enter');
await dash.waitForTimeout(300);
check('Enter in a field goes on', (await question()).includes(address), await question());
const answered = [];
for (let n = 0; n < 8 && !(await dash.locator('.bb-paper--full').count()); n++) {
  answered.push((await question()).slice(0, 40));
  await dash.screenshot({ path: resolve(SHOTS, `step-${n + 3}-light.png`), fullPage: true });
  const q = await question();
  if (q.includes('Hvor mye eier')) {
    // Unequal equity, each gets it back first (the default): the KPI question shows.
    const kpi = dash.getByLabel('Ja, justert etter prisstigningen');
    check('equity-first asks about inflation', (await kpi.count()) === 1);
    await kpi.focus();
    await dash.keyboard.press('Space');
    await dash.waitForTimeout(200);
    check('choosing inflation shows in the preview', (await paper()).includes('konsumprisindeksen'));
    await dash.getByLabel('Alt deles etter eierandelene').check();
    await dash.waitForTimeout(200);
    check('sharing all by ownership drops the inflation question', (await dash.getByLabel('Ja, justert etter prisstigningen').count()) === 0 && !(await paper()).includes('konsumprisindeksen'));
    await dash.getByLabel(/egenkapitalen sin tilbake først/).check();
    await dash.waitForTimeout(200);
    check('and back again, the inflation answer is kept', await dash.getByLabel('Ja, justert etter prisstigningen').isChecked());
  }
  if (q.includes('går fra hverandre')) {
    const deadline = (await dash.locator('.bb-deal-deadline').innerText()).replace(/\u00a0/g, ' ');
    check('the usual three months is said plainly', deadline.includes('tre måneder') && deadline.includes('rente') && (await dash.getByLabel('seks måneder').count()) === 0, deadline);
    await dash.getByRole('button', { name: 'Ønsker dere en annen frist?' }).focus();
    await dash.keyboard.press('Enter');
    await dash.waitForTimeout(200);
    const six = dash.getByLabel('seks måneder');
    check('another deadline opens two, three and six months', (await dash.locator('input[name=bb-deal-months]').count()) === 3 && (await dash.getByLabel('tre måneder').isChecked()));
    await six.focus();
    await dash.keyboard.press('Space');
    await dash.waitForTimeout(200);
    check('the plain sentence follows the choice', (await dash.locator('.bb-deal-deadline').innerText()).includes('seks måneder'));
  }
  await dash.locator('.bb-guide-nav button[type=submit]').focus();
  await dash.keyboard.press('Enter');
  await dash.waitForTimeout(300);
}
check('the questions can all be passed by keyboard', (await dash.locator('.bb-paper--full').count()) === 1, answered.join(' | '));
const full = (await dash.locator('.bb-paper--full').innerText()).replace(/ /g, ' ');
check('the review has the pasted home', full.includes(address));
check('the review has the inflation clause and six months', full.includes('konsumprisindeksen') && full.includes('forsinkelsesrente') && /seks måneder|6 måneder/.test(full));
check('and the bank with æøå', full.includes('Sparebanken Øst'));
await dash.screenshot({ path: resolve(SHOTS, 'review-light.png'), fullPage: true });

async function savePdf(lang) {
  const b = outside.length;
  const btn = dash.getByRole('button', { name: 'Last ned PDF' });
  await btn.focus();
  const [dl] = await Promise.all([dash.waitForEvent('download'), dash.keyboard.press('Enter')]);
  const file = resolve(SHOTS, `agreement-${lang}.pdf`);
  await dl.saveAs(file);
  const pdf = readFileSync(file, 'latin1');
  check(`${lang} PDF saved by keyboard`, pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF'), dl.suggestedFilename());
  check(`${lang} PDF sent nothing`, outside.length === b, outside.slice(b).join(', '));
  return pdf;
}
const nb = await savePdf('nb');
// The PDF's words as a reader sees them (poppler's pdftotext).
const words = (lang) => {
  try {
    return execFileSync('pdftotext', [resolve(SHOTS, `agreement-${lang}.pdf`), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
  } catch {
    return undefined;
  }
};
const nbWords = words('nb');
if (nbWords == null) console.log('skip PDF wording checks (no pdftotext)');
else {
  check('nb PDF: equity follows KPI', nbWords.includes('konsumprisindeksen'));
  check('nb PDF: six months and late-payment interest', nbWords.includes('seks måneder') && nbWords.includes('forsinkelsesrente'));
  check('nb PDF: æøå, «», § come out as written', ['Åse Ødegård', 'Bjørn Ærø', '«Senere innskudd»', '§ 6'].every((w) => nbWords.includes(w)));
}
check('nb PDF carries æøå as WinAnsi', nb.includes('(\xc5se \xd8deg\xe5rd)') || nb.includes('\xc5se \xd8deg\xe5rd'));
await dash.getByRole('button', { name: 'English' }).click();
await dash.waitForTimeout(200);
await dash.screenshot({ path: resolve(SHOTS, 'review-en-light.png'), fullPage: true });
const en = await savePdf('en');
const enWords = words('en');
if (enWords != null) check('en PDF: KPI and late-payment interest', enWords.includes('consumer price index') && enWords.includes('late-payment interest'));
await dash.getByRole('button', { name: 'Norsk' }).click();

// --- Dark mode and narrow windows ------------------------------------------
await dash.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, theme: 'dark' } });
});
for (const width of [1440, 1024, 768, 390]) {
  await dash.setViewportSize({ width, height: 900 });
  await dash.goto(`${D}#agreement`);
  await dash.reload();
  await dash.waitForTimeout(500);
  let worst = await sideways();
  for (let n = 0; n < 11 && !(await dash.locator('.bb-paper--full').count()); n++) {
    if (width === 1440 || width === 390) await dash.screenshot({ path: resolve(SHOTS, `w${width}-dark-${n}.png`), fullPage: n === 1 || width === 390 });
    worst = Math.max(worst, await sideways());
    await next();
  }
  worst = Math.max(worst, await sideways());
  await dash.screenshot({ path: resolve(SHOTS, `w${width}-dark-review.png`), fullPage: false });
  check(`no sideways scroll at ${width}px in dark mode`, worst <= 0, `${worst}px`);
}

check('no page errors', errors.length === 0, errors.join(' | '));
check('nothing but Finn pages for the pasted listing and Finn images left the computer', outside.every((u) => (u.startsWith('https://www.finn.no/') && u.includes(live)) || u.startsWith('https://images.finncdn.no/') || u.includes('99999999999')), [...new Set(outside)].join(', '));

await ctx.close();
console.log(`\nshots in ${SHOTS}`);
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
