// The Finances walk-through, in the PRODUCTION build with real clicks and
// keys: it is the whole page until finished or skipped, it asks alone or
// together first, a pair gets names, equity each, the split (and income only
// when the split follows it), every answer is stored, and people who already
// set things up are not walked through again.
//
//   npm run build && node e2e/guide.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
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
ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

const D = `chrome-extension://${extId}/dashboard.html`;
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(e.message));
const store = () => dash.evaluate(() => chrome.storage.local.get(null));
const settings = async () => (await store()).settings ?? {};
async function fresh(seed) {
  await dash.goto(D);
  // Buying is already known here (from a saved home or the empty overview);
  // the buy-or-rent first question is covered by e2e/aim.mjs.
  seed = { ...seed, settings: { aim: 'buy', ...(seed?.settings ?? {}) } };
  await dash.evaluate(async (s) => {
    await chrome.storage.local.clear();
    if (s) await chrome.storage.local.set(s);
  }, seed);
  await dash.goto(`${D}#money`);
  await dash.reload();
  await dash.waitForTimeout(900);
}
const guide = dash.locator('.bb-guide');
const count = () => dash.locator('.bb-guide-count').innerText().catch(() => '');
const question = () => dash.locator('.bb-guide-step h2').innerText().catch(() => '');
const restHidden = async () => (await dash.locator('.bb-buyers, .bb-money-grid, .bb-money-offers, .bb-lede').count()) === 0;
const next = () => dash.locator('.bb-guide-nav button[type=submit]').click().then(() => dash.waitForTimeout(300));

// --- A new user, buying together, the whole way through ---------------------
await fresh();
check('new user: Finances opens on the walk-through', (await guide.count()) === 1);
check('new user: nothing else on the page while it is open', await restHidden());
check('first question is alone or together', (await question()).includes('alene, eller er dere to'), await question());
check('alone path counts six questions', (await count()) === '1 av 6' && (await dash.locator('.bb-guide-title').innerText()).startsWith('Seks spørsmål'), await count());
check('first visit: neither tile looks chosen', (await dash.locator('.bb-guide-tile[aria-pressed=true]').count()) === 0);
check('one click answers it: no Neste, no line above or below, only the calm note', (await dash.locator('.bb-guide-nav').count()) === 0 && (await dash.locator('.bb-guide-step .bb-explain').innerText()) === 'Alt dette kan du endre senere, så ingen stress.' && (await dash.locator('.bb-guide').evaluate((e) => getComputedStyle(e).borderTopStyle + getComputedStyle(e).borderBottomStyle)) === 'nonenone');
check('tiles carry an icon each', (await dash.locator('.bb-guide-tile svg').count()) === 2);
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);
check('one click on "Vi er to" goes on, with the pair’s questions in the count', (await count()) === '2 av 8', await count());

check('second question asks the names', (await question()).includes('Hva heter dere'), await question());
check('name field has the cursor', await dash.evaluate(() => document.activeElement?.tagName === 'INPUT'));
await dash.keyboard.type('Kari');
await dash.getByLabel('Den andres', { exact: true }).fill('Ola');
await next();
check('together stored after the first answer', (await settings()).together === true);
check('names stored', (await settings()).myName === 'Kari' && (await settings()).partner?.name === 'Ola');
check('equity asks each of you, by name', (await question()).includes('hver av dere') && (await dash.getByLabel('Kari, kr').count()) === 1 && (await dash.getByLabel('Ola, kr').count()) === 1);
await dash.getByLabel('Kari, kr').pressSequentially('600000');
await dash.getByLabel('Ola, kr').pressSequentially('200000');
check('amounts group while typing', (await dash.getByLabel('Kari, kr').inputValue()).replace(/\s/g, ' ') === '600 000', await dash.getByLabel('Kari, kr').inputValue());
await next();
const s1 = await settings();
check('both equities stored', s1.equity === 600000 && s1.partner?.equity === 200000, `${s1.equity} / ${s1.partner?.equity}`);
check('split question names what is split', (await question()).includes('boligkostnadene') && (await dash.locator('.bb-guide-step .bb-explain').innerText()).includes('Strøm, internett og forsikring er ikke med'), await question());
const slider = dash.locator('#bb-guide-own');
check('ownership starts where the equity is (75 / 25)', (await slider.inputValue()) === '75' && (await dash.locator('.bb-guide-own .bb-num').innerText()).includes('Kari 75 % · Ola 25 %'));
await dash.getByLabel('Etter hva hver får utbetalt').click();
check('split by income: no ownership slider, count unchanged', (await count()) === '4 av 8' && (await slider.count()) === 0, await count());
// Back and forth keeps what was typed.
await dash.locator('.bb-guide-nav button', { hasText: 'Tilbake' }).click();
await dash.waitForTimeout(200);
check('back keeps the amounts', (await dash.getByLabel('Ola, kr').inputValue()).replace(/\s/g, ' ') === '200 000');
await next();
check('the split choice is kept too', await dash.getByLabel('Etter hva hver får utbetalt').isChecked());
await next();
check('income question, by name', (await question()).includes('utbetalt i måneden') && (await dash.getByLabel('Kari, kr').count()) === 1);
await dash.getByLabel('Kari, kr').pressSequentially('45000');
await dash.getByLabel('Ola, kr').pressSequentially('30000');
await next();
const s2 = await settings();
check('split and rent split follow income', s2.payBy === 'income' && s2.rentPayBy === 'income', `${s2.payBy} / ${s2.rentPayBy}`);
check('incomes stored', s2.incomeMonthly === 45000 && s2.partner?.incomeMonthly === 30000);
check('then what you want left, naming what is taken first', (await question()).includes('ønsker dere å ha igjen') && (await dash.locator('.bb-guide-step .bb-explain').innerText()).includes('lånet (renter og avdrag), felleskostnadene og kommunale avgifter'), await question());
await dash.getByLabel('kr', { exact: true }).pressSequentially('25000');
await dash.waitForTimeout(150);
check('live line: what the home can cost', (await dash.locator('.bb-guide-live').innerText().catch(() => '')).replace(/\s/g, ' ').includes('opptil 50 000 kr'), await dash.locator('.bb-guide-live').innerText().catch(() => ''));
await next();
check('wanted left stored', (await settings()).leftMonthly === 25000, `${(await settings()).leftMonthly}`);
check('then the rate, to the two of you', (await question()).includes('tilbudt dere') && (await count()) === '7 av 8');
await dash.getByLabel('Rente, %').pressSequentially('4,9');
await next();
check('last question is yearly income, by name', (await question()).includes('tjener dere i året') && (await count()) === '8 av 8', await question());
check('last button says Ferdig', (await dash.locator('.bb-guide-nav button[type=submit]').innerText()).includes('Ferdig'));
await dash.getByLabel('Kari, kr').pressSequentially('700000');
await dash.getByLabel('Ola, kr').pressSequentially('500000');
await dash.waitForTimeout(150);
check('live line: five times the income', (await dash.locator('.bb-guide-live').innerText().catch(() => '')).replace(/\s/g, ' ').includes('6 000 000'), await dash.locator('.bb-guide-live').innerText().catch(() => ''));
await next();
const done = await store();
check('finishing stores guideDone, the offer and both yearly incomes', done.settings?.guideDone === true && done.offers?.offers?.length === 1 && done.offers.offers[0].ratePct === 4.9 && done.settings.incomeYearly === 700000 && done.settings.partner?.incomeYearly === 500000);
check('after finishing, the page is back', (await guide.count()) === 0 && (await dash.locator('.bb-buyers').count()) === 1 && (await dash.locator('.bb-money-offers').count()) === 1);
check('the buyers table shows both names', (await dash.locator('.bb-people').innerText().catch(() => '')).includes('Utbetalt') && (await dash.locator('.bb-name-input').nth(1).inputValue()) === 'Ola');
await dash.reload();
await dash.waitForTimeout(900);
check('finished: not shown again on reload', (await guide.count()) === 0);

// Reopening shows the answers given, and is again the whole page.
await dash.getByText('Gå gjennom økonomien steg for steg').click();
await dash.waitForTimeout(300);
check('reopened: whole page, "Vi er to" chosen', (await guide.count()) === 1 && (await restHidden()) && (await dash.getByRole('button', { name: 'Vi er to' }).getAttribute('aria-pressed')) === 'true');
check('reopened with an offer: no rate question', (await count()) === '1 av 7', await count());
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);
check('reopened: names filled in', (await dash.getByLabel('Ditt fornavn').inputValue()) === 'Kari');
await dash.locator('.bb-guide-top button').click();
await dash.waitForTimeout(300);
check('Hopp over closes a reopened guide', (await guide.count()) === 0 && (await dash.locator('.bb-buyers').count()) === 1);

// --- Alone, split by ownership not asked, offer skipped ---------------------
await fresh();
await dash.getByRole('button', { name: 'Bare meg' }).click();
await dash.waitForTimeout(300);
check('alone: equity in one field', (await question()).includes('Hvor mye har du spart') && (await count()) === '2 av 6');
await dash.locator('.bb-guide-nav button', { hasText: 'Tilbake' }).click();
await dash.waitForTimeout(200);
check('alone: back shows "Bare meg" as the answer given', (await dash.getByRole('button', { name: 'Bare meg' }).getAttribute('aria-pressed')) === 'true');
await dash.getByRole('button', { name: 'Bare meg' }).click();
await dash.waitForTimeout(300);
await dash.keyboard.type('350000');
await next();
check('alone: pay asks "du"', (await question()).includes('får du utbetalt'));
await next();
await next();
check('alone: rate asks "deg"', (await question()).includes('tilbudt deg'));
await next();
await next();
const s3 = await store();
check('alone: equity stored, no offer from an empty rate', s3.settings?.equity === 350000 && s3.settings?.together === false && (s3.offers?.offers ?? []).length === 0 && s3.settings?.guideDone === true);

// --- Together, split by ownership: no income question, share stored ----------
await fresh();
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);

await next();
await next();
check('pair with only one equity: share stays at 50 / 50', (await slider.inputValue()) === '50', await slider.inputValue());
await slider.focus();
await slider.fill('60');
check('ownership choice keeps the count at eight', (await count()) === '4 av 8', await count());
await next();
await next();
await next();
await dash.getByLabel('Rente, %').pressSequentially('5');
await next();
await next();
const s4 = await settings();
check('ownership share and split stored, rent shared equally', s4.payBy === 'ownership' && s4.ownershipPct === 60 && s4.rentPayBy === 'equal', `${s4.payBy} ${s4.ownershipPct} ${s4.rentPayBy}`);

// --- Leaving half-way: still the whole page until Ferdig or Hopp over ---------
await fresh();
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);
await dash.getByLabel('Ditt fornavn').fill('Kari');
await dash.getByLabel('Den andres', { exact: true }).fill('Ola');
await next();
await dash.getByLabel('Kari, kr').pressSequentially('600000');
await dash.getByLabel('Ola, kr').pressSequentially('200000');
await next();
await dash.goto(`${D}#book`);
await dash.waitForTimeout(500);
await dash.goto(`${D}#money`);
await dash.waitForTimeout(900);
check('left half-way for another tab: still the whole page', (await guide.count()) === 1 && (await restHidden()));
await dash.reload();
await dash.waitForTimeout(900);
check('left half-way and reloaded: still the whole page', (await guide.count()) === 1 && (await restHidden()));
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);
await next();
check('coming back: equity answers filled in, not grey examples', (await dash.getByLabel('Kari, kr').inputValue()).replace(/\s/g, ' ') === '600 000' && (await dash.getByLabel('Ola, kr').inputValue()).replace(/\s/g, ' ') === '200 000', await dash.getByLabel('Kari, kr').inputValue());
await next();
await slider.focus();
await slider.fill('55');
await next();
await dash.locator('.bb-guide-top button').click();
await dash.waitForTimeout(300);
check('skipped after coming back: page back', (await guide.count()) === 0 && (await settings()).guideOpen === false);
await dash.getByText('Gå gjennom økonomien steg for steg').click();
await dash.waitForTimeout(300);
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);
await next();
await next();
check('reopened: a share chosen before is kept when the amounts are unchanged', (await slider.inputValue()) === '55', await slider.inputValue());
await dash.locator('.bb-guide-top button').click();
await dash.waitForTimeout(300);

// --- Skip right away ----------------------------------------------------------
await fresh();
await dash.locator('.bb-guide-top button').click();
await dash.waitForTimeout(300);
check('skip: page back, guideDone stored', (await guide.count()) === 0 && (await dash.locator('.bb-buyers').count()) === 1 && (await settings()).guideDone === true);
await dash.reload();
await dash.waitForTimeout(900);
check('skip: stays skipped on reload', (await guide.count()) === 0);

// --- People who set things up before the guide existed in this form ----------
const base = { locale: 'nb', guideDone: false, calendarAsked: true, twinPhotos: 'two' };
await fresh({ settings: { ...base, together: true, partner: { name: 'Ola', equity: 100000, incomeMonthly: 0 } } });
check('existing pair: not walked through again', (await guide.count()) === 0 && (await dash.locator('.bb-people').count()) === 1);
await fresh({ settings: { ...base, equity: 420000 } });
check('existing equity: not walked through again', (await guide.count()) === 0);
await fresh({ settings: base, offers: { amount: 0, offers: [{ id: 'o1', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'o1' } });
check('existing offer: not walked through again', (await guide.count()) === 0);

// --- Dark theme screenshot of the pair questions ------------------------------
await fresh({ settings: { ...base, theme: 'dark' } });
await dash.getByRole('button', { name: 'Vi er to' }).click();
await dash.waitForTimeout(300);

await dash.getByLabel('Ditt fornavn').fill('Kari');
await dash.getByLabel('Den andres', { exact: true }).fill('Ola');
await next();
await dash.getByLabel('Kari, kr').pressSequentially('600000');
await dash.getByLabel('Ola, kr').pressSequentially('200000');
await next();
if (process.env.SHOTS) {
  await dash.screenshot({ path: `${process.env.SHOTS}/guide-split-dark.png` });
  await dash.locator('.bb-guide-nav button', { hasText: 'Tilbake' }).click();
  await dash.waitForTimeout(200);
  await dash.screenshot({ path: `${process.env.SHOTS}/guide-equity-dark.png` });
  await fresh({ settings: { ...base, theme: 'light' } });
  await dash.screenshot({ path: `${process.env.SHOTS}/guide-who-light.png` });
}

// --- Two together: the money copy says "dere", alone it says "du" -----------
await fresh({ settings: { locale: 'nb', guideDone: true, together: true } });
const pairText = await dash.locator('main').innerText();
check('together: offers and bank amount say "dere"', pairText.includes('Legg inn tilbudene dere har fått') && pairText.includes('sett dem opp mot hverandre') && pairText.includes('Banken låner dere opptil') && pairText.includes('Pengene deres'), '');
await dash.evaluate(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, together: false } })));
await dash.waitForTimeout(500);
const aloneText = await dash.locator('main').innerText();
check('alone again: back to "du", without a reload', aloneText.includes('Legg inn tilbudene du har fått') && aloneText.includes('Banken låner deg opptil'));

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
