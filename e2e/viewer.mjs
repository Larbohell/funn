// The photo viewer and the saved line, in the PRODUCTION build, against live
// finn.no, with real mouse clicks and keys. Guards the 2026-11-20 fixes:
// a click on Finn's own photo opens ours; arrow keys step photos even when
// focus sits elsewhere; the photo never spills over the caption bar on a
// short window; "Skjul alle" / "Vis alle igjen"; "Ikke lagret ennå" turning
// into "Lagret i boken din" after a tag.
//
//   npm run build && node e2e/viewer.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const LISTING = process.env.LISTING ?? '460645689';
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
mkdirSync('e2e/out', { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=en-GB'],
  // A short laptop window: where the photo used to cover the caption bar.
  viewport: { width: 1280, height: 680 },
  locale: 'en-GB',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ui = await closedUI(page);
const listing = async () => (await sw.evaluate((id) => chrome.storage.local.get(`listing:${id}`), LISTING))[`listing:${LISTING}`];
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

await page.goto(`https://www.finn.no/realestate/homes/ad.html?finnkode=${LISTING}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
for (const f of page.frames()) {
  const b = f.locator('button:has-text("Godta alle")');
  if (await b.count().catch(() => 0)) {
    await b.first().click().catch(() => {});
    break;
  }
}
await page.waitForTimeout(2500);

// Language: an English browser still gets Norwegian until the user picks English.
check('Norwegian by default, even in an English browser', (await ui.loc('.bb-panel .bb-p-saved').innerText()).includes('Ikke lagret ennå'));

// Saved line
check('saved line explains how to save', /merkelapp.*notat/s.test(await ui.loc('.bb-panel .bb-p-saved-how').innerText()));
await ui.loc('.bb-panel .bb-p-saved-how button', { hasText: 'merkelapp' }).click();
await page.waitForTimeout(700);
check('"merkelapp" jumps to the tags', await ui.loc('.bb-panel .bb-flash').count() === 1);
await ui.loc('.bb-panel button', { hasText: 'Kanskje' }).click();
check('tagging saves the home', await until(async () => !!(await listing())));
check('saved line turns into "Lagret i boken din"', await until(async () => (await ui.loc('.bb-panel .bb-p-saved.is-saved').innerText()).includes('Lagret i boken din')));

// Finn's own photo opens ours
const box = await page.locator('[data-testid=gallery-main]').boundingBox();
const url = page.url();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
check('click on Finn photo opens our viewer', await until(async () => (await ui.loc('.bb-g .bb-g-viewer').count()) === 1));
check("Finn's own viewer stays shut", page.url() === url && (await page.locator('[role=dialog]:visible').count()) === 0, page.url());
const pos = () => ui.loc('.bb-g .bb-g-viewer-foot .bb-num').innerText();
const focus = () => ui.loc('.bb-g').evaluate((el) => el.getRootNode().activeElement?.className ?? 'none');
check('the photo, not the close button, has focus', (await focus()).includes('bb-g-stage'), await focus());
const p0 = await pos();
await page.keyboard.press('ArrowRight');
check('arrow key steps to the next photo', await until(async () => (await pos()) !== p0), `${p0} -> ${await pos()}`);
// Focus on the close button: arrows must still step photos.
await ui.loc('.bb-g .bb-g-close').evaluate((b) => b.focus());
const p1 = await pos();
await page.keyboard.press('ArrowLeft');
check('arrow keys work with focus on the close button', await until(async () => (await pos()) !== p1), `${p1} -> ${await pos()}`);
check('close button keeps the gallery open on arrows', (await ui.loc('.bb-g').count()) === 1);
for (let i = 0; i < 3; i++) {
  const before = await pos();
  await ui.loc('.bb-g .bb-g-next').click();
  check(`next button steps (${i + 1})`, await until(async () => (await pos()) !== before), `${before} -> ${await pos()}`);
  await page.waitForTimeout(400);
  const fit = await ui.loc('.bb-g .bb-g-big').evaluate((img) => {
    const r = img.getBoundingClientRect();
    const s = img.closest('.bb-g-stage').getBoundingClientRect();
    return r.bottom <= s.bottom + 0.5 && r.top >= s.top - 0.5;
  });
  check(`photo stays inside the stage (${i + 1})`, fit);
}
await page.screenshot({ path: 'e2e/out/viewer-short-window.png' });
await page.keyboard.press('Escape');
check('Escape goes back to the grid', await until(async () => (await ui.loc('.bb-g .bb-g-tile').count()) > 5));

// Hide all, then show all again
const n = await ui.loc('.bb-g .bb-g-sec .bb-g-tile').count();
await ui.loc('.bb-g [data-bb-g="hide-all"]').click();
check('"Skjul alle" hides every photo', await until(async () => (await listing())?.photos?.hidden?.length === n), `${(await listing())?.photos?.hidden?.length} of ${n}`);
check('hidden photos open right away to pick from', await ui.loc('.bb-g details.bb-g-hidden').evaluate((d) => d.open));
await ui.loc('.bb-g .bb-g-hidden button', { hasText: 'Vis igjen' }).first().click();
check('"Vis igjen" brings one back', await until(async () => (await ui.loc('.bb-g .bb-g-sec .bb-g-tile').count()) === 1));
await ui.loc('.bb-g [data-bb-g="unhide-all"]').click();
check('"Vis alle igjen" brings all back', await until(async () => !(await listing())?.photos?.hidden?.length && (await ui.loc('.bb-g .bb-g-sec .bb-g-tile').count()) === n));
await page.keyboard.press('Escape');
check('Escape closes the gallery', await until(async () => (await ui.loc('.bb-g').count()) === 0));

// Finn's carousel arrows still work as Finn's
const nextArrow = page.locator('[data-testid=gallery-main] button').last();
if (await nextArrow.count()) {
  await nextArrow.click().catch(() => {});
  await page.waitForTimeout(500);
  check("Finn's carousel arrow is not taken over", (await ui.loc('.bb-g').count()) === 0);
}

// ---------------- Book: every listing picture opens the viewer ----------------
const extId = new URL(sw.url()).host;
const SECOND = process.env.SECOND ?? '481331672';
await page.goto(`https://www.finn.no/realestate/homes/ad.html?finnkode=${SECOND}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
await ui.loc('.bb-panel button', { hasText: 'Kanskje' }).click();
await page.waitForTimeout(800);
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(`book: ${e.message}`));
const consoleErrors = [];
dash.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
const D = (sel) => dash.locator(sel);
async function bookViewer(where) {
  check(`${where}: picture opens the viewer`, await until(async () => (await D('.bb-g .bb-g-viewer').count()) === 1));
  const all = await until(async () => /\/ (\d+)/.exec(await D('.bb-g .bb-g-viewer-foot .bb-num').innerText())?.[1] > 5 && (await D('.bb-g .bb-g-viewer-foot .bb-num').innerText()), 6000);
  check(`${where}: the full photo list is read from Finn`, !!all, await D('.bb-g .bb-g-viewer-foot .bb-num').innerText().catch(() => ''));
  const before = await D('.bb-g .bb-g-viewer-foot .bb-num').innerText();
  await dash.keyboard.press('ArrowRight');
  check(`${where}: arrow key steps`, await until(async () => (await D('.bb-g .bb-g-viewer-foot .bb-num').innerText()) !== before));
  await dash.keyboard.press('Escape');
  await dash.keyboard.press('Escape');
  check(`${where}: Escape closes`, await until(async () => (await D('.bb-g').count()) === 0));
}
await dash.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await dash.waitForTimeout(1500);
await D(`tr:has(a[href*="${LISTING}"]) .bb-photo-open`).first().click();
await bookViewer('homes');
check('homes: focus returns to the picture after closing', await dash.evaluate(() => document.activeElement?.classList.contains('bb-photo-open')));
check('book: reading photos from Finn logs no console errors', consoleErrors.length === 0, `${consoleErrors.length}: ${consoleErrors[0] ?? ''}`.slice(0, 160));
await dash.goto(`chrome-extension://${extId}/dashboard.html#viewings`);
await dash.waitForTimeout(1500);
if (await D(`[data-bb-plan-item="${LISTING}"] .bb-photo-open`).count()) {
  await D(`[data-bb-plan-item="${LISTING}"] .bb-photo-open`).first().click();
  await bookViewer('viewings');
  await dash.setViewportSize({ width: 600, height: 800 });
  await dash.waitForTimeout(300);
  const w = await D(`[data-bb-plan-item="${LISTING}"] .bb-home-addr`).first().evaluate((a) => a.getBoundingClientRect().width);
  check('viewings: narrow window keeps the address readable', w > 150, `${Math.round(w)} px`);
  await dash.setViewportSize({ width: 1280, height: 680 });
} else console.log('skip viewings: the listing has no upcoming viewing');
await dash.goto(`chrome-extension://${extId}/dashboard.html#compare=${LISTING},${SECOND}`);
await dash.waitForTimeout(1500);
if (await D('.bb-cmp-head .bb-photo-open').count()) {
  await D('.bb-cmp-head .bb-photo-open').first().click();
  await bookViewer('compare');
} else console.log('skip compare: no column picture');
// Hiding the picture a home shows: the book switches to the first photo still kept.
const keyOf = (u) => (u ?? '').replace(/\/dynamic\/[a-z0-9]+\//, '/dynamic/default/');
await dash.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await dash.waitForTimeout(1500);
const thumbOf = () => D(`tr:has(a[href*="${SECOND}"]) img.bb-thumb`).first().getAttribute('src');
const coverBefore = keyOf(await thumbOf());
await D(`tr:has(a[href*="${SECOND}"]) .bb-photo-open`).first().click();
await until(async () => /\/ (\d+)/.exec(await D('.bb-g .bb-g-viewer-foot .bb-num').innerText())?.[1] > 5, 6000);
await dash.locator('.bb-g .bb-g-viewer-foot button', { hasText: 'Skjul' }).click();
await page.waitForTimeout(500);
await dash.keyboard.press('Escape');
await dash.keyboard.press('Escape');
const second = async () => (await sw.evaluate((id) => chrome.storage.local.get(`listing:${id}`), SECOND))[`listing:${SECOND}`];
check('hiding the cover stores it as hidden', await until(async () => (await second())?.photos?.hidden?.includes(coverBefore)), coverBefore);
const coverAfter = await until(async () => { const k = keyOf(await thumbOf()); return k && k !== coverBefore ? k : undefined; });
check('the home picture switches to a photo you kept', !!coverAfter && !(await second()).photos.hidden.includes(coverAfter), `${coverBefore} -> ${coverAfter}`);
await D(`tr:has(a[href*="${SECOND}"]) .bb-photo-open`).first().click();
check('clicking it opens the viewer on that photo', await until(async () => keyOf(await D('.bb-g .bb-g-big').getAttribute('src')) === coverAfter));
// Pin and unpin while the cover is hidden: the kept photo must stay the picture.
await dash.locator('.bb-g .bb-g-viewer-foot button', { hasText: 'Fest' }).click();
await page.waitForTimeout(400);
await dash.locator('.bb-g .bb-g-viewer-foot button', { hasText: 'Løsne' }).click();
await page.waitForTimeout(600);
check('pinning and unpinning keeps the kept photo as the picture', (await second())?.photos?.fallback?.uri === coverAfter, JSON.stringify((await second())?.photos?.fallback));
await dash.keyboard.press('Escape');
await dash.keyboard.press('Escape');

await dash.screenshot({ path: 'e2e/out/viewer-book.png' });

check('no page errors from us', !errors.some((m) => /boligbok|chrome-extension/i.test(m)), errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
