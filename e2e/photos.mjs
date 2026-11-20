// Photos, floor plans and the condition report, in the PRODUCTION build,
// against live finn.no, with real mouse clicks and typing. Checks that every
// control changes what is stored and that Homes and Compare follow.
//
//   npm run build && node e2e/photos.mjs
//
// LISTING must be a live home for sale whose agent writes a TG summary we
// can read (DNB writes "På denne eiendommen har følgende fått tilstandsgrad
// 3:" lists). SECOND is another live home for sale with floor plans.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const LISTING = process.env.LISTING ?? '460645689';
const SECOND = process.env.SECOND ?? '481331672';
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
mkdirSync('e2e/out', { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: Number(process.env.DPR ?? 1),
  locale: 'nb-NO',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
// Finn's own analytics (pulse) sometimes throws; only our errors count.
page.on('pageerror', (e) => !/reading '(update|track)'/.test(e.message) && errors.push(e.message));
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
async function go(url) {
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
/** What Finn's own page data says, read the same way a person could see it. */
const pageData = () =>
  page.evaluate(() => {
    const ctx = window.__reactRouterContext;
    const text = Array.from(document.scripts).map((s) => s.textContent).join('\n');
    const n = (re) => (text.match(re) ?? []).length;
    return { hasCtx: !!ctx, images: n(/images\.finncdn\.no\/dynamic\/default\/[^"\\]+/g) };
  });

// ---------------- Listing panel ----------------
await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${LISTING}`);
const P = (sel, o) => ui.loc(`.bb-panel ${sel}`, o);
const G = (sel, o) => ui.loc(`.bb-g ${sel}`, o);
check('panel injected', (await ui.loc('.bb-panel').count()) === 1);
check('nothing stored before the user acts', !(await listing(LISTING)));

// Condition report
const tgLine = await P('.bb-tg-line').innerText().catch(() => '');
check('condition: TG summary shown', /\d+ × TG3/.test(tgLine) || /Ingen TG3/.test(tgLine), tgLine);
check('condition: plain-language explanation', (await P('.bb-tg', { hasText: 'store eller alvorlige avvik' }).count()) === 1);
const items = await P('.bb-tg-items li').count();
const tg3 = Number(tgLine.match(/(\d+) × TG3/)?.[1] ?? 0);
if (tg3 > 3) {
  check('condition: three TG3 items first', items === 3, `${items}`);
  await P('.bb-tg button.bb-link').click();
  check('condition: "Vis alle" shows every TG3 item', await until(async () => (await P('.bb-tg-items li').count()) === tg3), `${await P('.bb-tg-items li').count()} of ${tg3}`);
}
check('condition: says where it came from', (await P('.bb-tg-source').innerText()).includes('meglerens tekst'));
const href = await P('a.bb-prospectus-link').getAttribute('href').catch(() => null);
check('condition: prospectus link to the agent', /^https:\/\/[^/]*\.(no|com)\//.test(href ?? '') && !/finn\.no/.test(href), href);
check('condition: prospectus link opens a new tab without referrer', (await P('a.bb-prospectus-link').getAttribute('rel')).includes('noreferrer') && (await P('a.bb-prospectus-link').getAttribute('target')) === '_blank');
check('condition: honest hint about the agent site', (await P('.bb-prospectus').innerText()).includes('Noen ber om e-postadressen din'));
await P('.bb-p-cond').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: 'e2e/out/photos-panel-condition.png' });

// Photo section
const seeAll = await P('.bb-photo-btns button', { hasText: 'Se alle bilder' }).innerText();
const nPhotos = Number(seeAll.match(/\((\d+)\)/)?.[1]);
check('photos: panel offers the full gallery', nPhotos > 5, seeAll);
check('photos: tells how pinning works', (await P('.bb-p-photos .bb-hint').innerText()).includes('Fest bildene'));
await P('.bb-photo-btns button', { hasText: 'Se alle bilder' }).click();
check('gallery: opens', await until(async () => (await ui.loc('.bb-g').count()) === 1));
check('gallery: one tile per photo', (await G('.bb-g-tile').count()) === nPhotos, `${await G('.bb-g-tile').count()} vs ${nPhotos}`);
await page.waitForTimeout(1500);
const loaded = await G('.bb-g-grid').evaluate((el) => Array.from(el.querySelectorAll('img')).slice(0, 4).filter((i) => i.complete && i.naturalWidth > 0).length);
check('gallery: photos load from Finn', loaded >= 3, `${loaded} of first 4`);
await page.screenshot({ path: 'e2e/out/photos-gallery.png' });

// Pin two, reorder, unpin
const tileUri = (i) => G('.bb-g-tile img').nth(i).evaluate((img) => img.currentSrc || img.src);
const keyOf = (u) => u.replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/default/');
const u3 = keyOf(await tileUri(3));
await G('.bb-g-tile').nth(3).loc('button[aria-label="Fest"]').click();
check('gallery: pin stores the photo', await until(async () => (await listing(LISTING))?.photos?.pinned?.[0]?.uri === u3), JSON.stringify((await listing(LISTING))?.photos));
check('gallery: pinning adds the home to the book', !!(await listing(LISTING)));
check('gallery: pinned photo moves first', await until(async () => keyOf(await tileUri(0)) === u3));
const u6 = keyOf(await tileUri(6));
await G('.bb-g-tile').nth(6).loc('button[aria-label="Fest"]').click();
check('gallery: second pin goes after the first', await until(async () => (await listing(LISTING))?.photos?.pinned?.map((p) => p.uri).join() === [u3, u6].join()));
check('gallery: pinned photos get their own section', (await G('.bb-g-sec h3', { hasText: 'Bildene du har festet' }).count()) === 1);
await G('.bb-g-tile.is-pinned').nth(1).loc('button[aria-label="Flytt fram"]').click();
check('gallery: "Flytt fram" reorders', await until(async () => (await listing(LISTING))?.photos?.pinned?.map((p) => p.uri).join() === [u6, u3].join()));
await page.screenshot({ path: 'e2e/out/photos-gallery-pinned.png' });

// Hide one, then show it again
const uh = keyOf(await tileUri(4));
await G('.bb-g-tile').nth(4).loc('button[aria-label="Skjul"]').click();
check('gallery: hide stores the photo', await until(async () => (await listing(LISTING))?.photos?.hidden?.includes(uh)));
check('gallery: hidden photo leaves the grid', (await G('.bb-g-sec .bb-g-tile').count()) === nPhotos - 1);
await G('.bb-g-hidden summary').click();
await G('.bb-g-hidden button', { hasText: 'Vis igjen' }).click();
check('gallery: "Vis igjen" brings it back', await until(async () => !(await listing(LISTING))?.photos?.hidden?.length));

// Caption search
const captions = await G('.bb-g-body').evaluate((el) => Array.from(el.querySelectorAll('figcaption')).map((f) => f.textContent.toLowerCase()));
const word = ['bad', 'kjøkken', 'stue', 'soverom'].find((w) => captions.some((c) => c.includes(w)));
if (word) {
  const expected = captions.filter((c) => c.includes(word)).length;
  await G('.bb-g-search input').click();
  await page.waitForTimeout(200);
  await page.keyboard.type(word);
  check(`gallery: caption search «${word}»`, await until(async () => (await G('.bb-g-sec .bb-g-tile').count()) === expected), `${await G('.bb-g-sec .bb-g-tile').count()} vs ${expected}`);
  check('gallery: says how many matched', (await G('.bb-g-found').innerText()).includes(`«${word}»`));
  await page.screenshot({ path: 'e2e/out/photos-gallery-search.png' });
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  check('gallery: clearing the search shows all again', await until(async () => (await G('.bb-g-sec .bb-g-tile').count()) === nPhotos));
} else check('gallery: captions to search', false, 'no common words in captions');

// Large view
const cap0 = await G('.bb-g-tile figcaption').nth(2).innerText().catch(() => '');
await G('.bb-g-tile .bb-g-open').nth(2).click();
check('viewer: opens large', await until(async () => (await G('.bb-g-big').count()) === 1));
check('viewer: shows the caption', (await G('.bb-g-caption').innerText()) === cap0, cap0);
await page.waitForTimeout(800);
await page.screenshot({ path: 'e2e/out/photos-viewer.png' });
const counter0 = await G('.bb-g-viewer-foot .bb-num').innerText();
await page.keyboard.press('ArrowRight');
check('viewer: arrow key steps to the next photo', await until(async () => (await G('.bb-g-viewer-foot .bb-num').innerText()) !== counter0), counter0);
await G('.bb-g-next').click();
check('viewer: next button steps', await until(async () => (await G('.bb-g-viewer-foot .bb-num').innerText()).startsWith('5 ')), await G('.bb-g-viewer-foot .bb-num').innerText());
await page.keyboard.press('Escape');
check('viewer: Escape goes back to the grid', await until(async () => (await G('.bb-g-big').count()) === 0 && (await G('.bb-g-grid').count()) > 0));

// Floor plans
const plansTab = G('.bb-g-tab', { hasText: 'Plantegninger' });
const nPlans = Number((await plansTab.innerText()).match(/(\d+)/)?.[1] ?? 0);
if (nPlans > 0) {
  await plansTab.click();
  check('floor plans: own tab', await until(async () => (await G('.bb-g-tile.is-plan').count()) === nPlans), `${nPlans}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'e2e/out/photos-floorplans.png' });
}
await page.keyboard.press('Escape');
check('gallery: Escape closes', await until(async () => (await ui.loc('.bb-g').count()) === 0));
check('gallery: page scroll is given back', (await page.evaluate(() => document.documentElement.style.overflow)) === '');

// Panel strip
check('panel: pinned photos show as a strip', await until(async () => (await P('.bb-pin').count()) === 2));
check('panel: heading names who pinned them', (await P('.bb-p-photos h3').innerText()) === 'Bildene du har festet');
await P('.bb-pin').nth(1).click();
check('panel: a pinned photo opens large', await until(async () => (await ui.loc('.bb-g .bb-g-big').count()) === 1));
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await until(async () => (await ui.loc('.bb-g').count()) === 0);
await P('.bb-p-photos').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(600);
await page.screenshot({ path: 'e2e/out/photos-panel-strip.png' });

// Facts kept for the book
const stored = await listing(LISTING);
check('stored: condition summary kept', stored?.facts?.condition?.tg3 === tg3, JSON.stringify(stored?.facts?.condition)?.slice(0, 80));
check('stored: prospectus link kept', stored?.facts?.prospectusUrl === href);
check('stored: no images, only addresses', !JSON.stringify(stored).includes('data:image'));

// ---------------- A second home, for Compare ----------------
await go(`https://www.finn.no/realestate/homes/ad.html?finnkode=${SECOND}`);
await P('.bb-tagpick .bb-mark', { hasText: 'Kanskje' }).click();
check('second home added', await until(async () => (await listing(SECOND))?.tags?.includes('maybe')));
const secondPlans = (await listing(SECOND))?.facts?.floorPlans?.length ?? 0;
check('second home: floor plans kept for Compare', secondPlans > 0, `${secondPlans}`);

// ---------------- Book ----------------
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(`book: ${e.message}`));
await dash.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await dash.waitForTimeout(1200);
const row = dash.locator('tr', { has: dash.locator(`a[href*="${LISTING}"]`) }).first();
const thumb = await row.locator('img.bb-thumb').getAttribute('src');
check('homes: first pinned photo is the thumbnail', keyOf(thumb ?? '') === u6, thumb);
const link = row.locator('a[aria-label^="Salgsoppgave og tilstandsrapport"]');
check('homes: prospectus link in the row', (await link.count()) === 1 && (await link.getAttribute('href')) === href);

await dash.goto(`chrome-extension://${extId}/dashboard.html#compare=${LISTING},${SECOND}`);
await dash.waitForTimeout(1500);
const tgRow = dash.locator('tr', { has: dash.locator('th', { hasText: 'TG3, store avvik' }) });
check('compare: TG3 row', (await tgRow.count()) === 1);
check('compare: TG3 count for the first home', (await tgRow.locator('td').first().innerText()).trim() === String(tg3), await tgRow.locator('td').first().innerText().catch(() => ''));
const planRow = dash.locator('tr.bb-cmp-plans-row');
check('compare: floor plans side by side', (await planRow.count()) === 1 && (await planRow.locator('td').nth(1).locator('.bb-cmp-plan').count()) === secondPlans);
const head = await dash.locator('.bb-cmp-photo img').first().getAttribute('src');
check('compare: pinned photo heads the column', keyOf(head ?? '') === u6, head);
check('compare: prospectus row', (await dash.locator('tr', { has: dash.locator('th', { hasText: 'Salgsoppgave' }) }).locator('a.bb-prospectus-link').count()) >= 1);
await planRow.evaluate((el) => el.scrollIntoView({ block: 'center' }));
await dash.waitForTimeout(1200);
await dash.screenshot({ path: 'e2e/out/photos-compare.png' });
await planRow.locator('td').nth(1).locator('.bb-cmp-plan').first().click();
check('compare: a floor plan opens large', await until(async () => (await dash.locator('.bb-g .bb-g-big').count()) === 1));
check('compare: view only, no pin buttons', (await dash.locator('.bb-g button[aria-label="Fest"]').count()) === 0);
await dash.waitForTimeout(800);
await dash.screenshot({ path: 'e2e/out/photos-compare-plan.png' });
await dash.keyboard.press('Escape');
await dash.keyboard.press('Escape');
check('compare: Escape closes the plan', await until(async () => (await dash.locator('.bb-g').count()) === 0));

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(failed ? `${failed} FAILED` : 'photos and condition report work');
await ctx.close();
process.exit(failed ? 1 : 0);
