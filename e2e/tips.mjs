// Funn's own hover notes, in the PRODUCTION build with real mouse moves
// and keys: on a search card, in the listing panel and in the book. Checks
// that the note appears, says the right thing, stays in the viewport, is
// read out (aria-describedby), goes away on Escape, and that none of our UI
// still uses the browser's title tooltip.
//
//   npm run build && node e2e/tips.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
mkdirSync('e2e/out/tips', { recursive: true });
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
// Keep the one-time two-photo question off the cards these checks hover.
await sw.evaluate(() => chrome.storage.local.set({ settings: { twinPhotos: 'two', calendarAsked: true } }));
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ui = await closedUI(page);

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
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

const TIPS = '[data-boligbok="tips"]';
/** The note as drawn on Finn (inside our closed tips host). */
async function finnNote() {
  const n = ui.loc('.bb-tip.is-on', { host: TIPS });
  if (!(await n.count())) return null;
  return { text: await n.innerText(), box: await n.boundingBox() };
}
const inView = (b) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1440 && b.y + b.height <= 900;

/** No title attributes anywhere in our shadow roots. */
async function titlesLeft() {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const found = [];
  const walk = (n, ours) => {
    if (ours && n.attributes) {
      for (let i = 0; i < n.attributes.length; i += 2) if (n.attributes[i] === 'title') found.push(`${n.localName}: ${n.attributes[i + 1]}`);
    }
    const mine = ours || (n.attributes ?? []).includes('data-boligbok');
    for (const c of n.children ?? []) walk(c, mine);
    for (const s of n.shadowRoots ?? []) walk(s, mine);
  };
  walk(root, false);
  await cdp.detach();
  return found;
}

// ---------------- Search card ----------------
await go('https://www.finn.no/realestate/homes/search.html');
const CARD = '[data-boligbok="card"]';
const x = ui.loc('.bb-card button[aria-label="Velg bort"]', { host: CARD, hostIndex: 1 });
// Finn keeps re-laying out cards for a moment after load; let it settle.
for (let i = 0; i < 20 && (await ui.hosts(CARD)) < 5; i++) await page.waitForTimeout(250);
await page.waitForTimeout(1500);
await x.scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
await page.mouse.move(5, 5);
await x.hover();
await page.waitForTimeout(150);
check('card: no note before the pause', !(await finnNote()));
await page.waitForTimeout(600);
let n = await finnNote();
check('card: hovering Velg bort explains it', !!n && n.text.includes('Velg bort') && n.text.includes('søkeresultatene dine'), n?.text);
check('card: note inside the viewport', inView(n?.box), JSON.stringify(n?.box));
const xb = await x.boundingBox();
check('card: note sits right above the button', !!n && n.box.y + n.box.height <= xb.y && xb.y - (n.box.y + n.box.height) < 16);
check('card: described for screen readers', !!(await x.getAttribute('aria-describedby')));
await page.screenshot({ path: 'e2e/out/tips/card.png', clip: { x: Math.max(0, xb.x - 260), y: Math.max(0, xb.y - 120), width: 400, height: 170 } });
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('card: Escape dismisses', !(await finnNote()));
check('card: description removed after', !(await x.getAttribute('aria-describedby')));
// Moving to a neighbour while warm shows its note at once.
await page.mouse.move(10, 10);
const tagBtn = ui.loc('.bb-card button[aria-label="Merkelapper"]', { host: CARD, hostIndex: 1 });
await tagBtn.hover();
await page.waitForTimeout(600);
const noteBtn = ui.loc('.bb-card button[aria-label="Notat"]', { host: CARD, hostIndex: 1 });
await noteBtn.hover();
await page.waitForTimeout(60);
n = await finnNote();
check('card: moving along the bar shows the next note at once', !!n && n.text.includes('Notat'), n?.text);
await page.mouse.move(10, 10);
await page.waitForTimeout(300);
check('card: leaving hides the note', !(await finnNote()));
// Clicking hides it and opens the popover as before.
await tagBtn.hover();
await page.waitForTimeout(600);
await tagBtn.click();
await page.waitForTimeout(150);
check('card: clicking hides the note', !(await finnNote()));
check('card: the click still opens tags', (await ui.loc('.bb-pop').count()) === 1);
// Escape over a note closes only the note, not the open popover.
await page.mouse.move(10, 10);
await page.waitForTimeout(300);
await noteBtn.hover();
await page.waitForTimeout(700);
check('card: note shows while the popover is open', !!(await finnNote()));
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
check('card: Escape on a note leaves the popover open', !(await finnNote()) && (await ui.loc('.bb-pop').count()) === 1);
await page.keyboard.press('Escape');
check('search page: no title tooltips left in our UI', (await titlesLeft()).length === 0, (await titlesLeft()).slice(0, 3).join(' | '));

// ---------------- Listing panel ----------------
await go('https://www.finn.no/realestate/homes/ad.html?finnkode=481331672');
const book = ui.loc('.bb-panel button[aria-label="Åpne oversikten"]');
await book.hover();
await page.waitForTimeout(700);
n = await finnNote();
const bb = await book.boundingBox();
check('panel: book button explains itself', !!n && n.text.includes('Alle boligene du har lagret'), n?.text);
check('panel: note inside the viewport', inView(n?.box), JSON.stringify(n?.box));
check('panel: note does not run off the right edge', !!n && n.box.x + n.box.width <= 1440 - 7);
await page.screenshot({ path: 'e2e/out/tips/panel.png', clip: { x: 1440 - 420, y: Math.max(0, bb.y - 90), width: 420, height: 220 } });
// Keyboard: focus shows it.
await page.mouse.move(10, 10);
await page.waitForTimeout(300);
await book.focus();
await page.keyboard.press('Tab');
await page.keyboard.press('Shift+Tab');
await page.waitForTimeout(100);
n = await finnNote();
check('panel: keyboard focus shows the note', !!n && n.text.includes('Alle boligene'), n?.text);
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('panel: Escape dismisses the keyboard note', !(await finnNote()));
check('panel: Escape did not close the panel', (await ui.loc('.bb-panel').count()) === 1);
check('listing page: no title tooltips left in our UI', (await titlesLeft()).length === 0, (await titlesLeft()).slice(0, 3).join(' | '));

// ---------------- Equity gap note in the panel ----------------
await sw.evaluate(() =>
  chrome.storage.local.get('settings').then(({ settings }) =>
    chrome.storage.local.set({
      settings: { ...(settings ?? {}), equity: 50000, guideDone: true, twinPhotos: 'two', calendarAsked: true },
      offers: { amount: 0, offers: [{ bank: 'Testbank', feeMonthly: 50, id: 'eq1', ratePct: 5, setupFee: 0, years: 30 }], selected: 'eq1' },
    }),
  ),
);
await go('https://www.finn.no/realestate/homes/ad.html?finnkode=481331672');
const short = ui.loc('.bb-panel .bb-equity-short');
check('panel: equity gap line is shown', (await short.count()) === 1);
if (await short.count()) {
  await short.hover();
  await page.waitForTimeout(700);
  n = await finnNote();
  const num = (label) => {
    const m = n?.text.match(new RegExp(`${label}\\s+([\\d\\u00a0 ]+)\\u00a0kr`));
    return m ? Number(m[1].replace(/\D/g, '')) : NaN;
  };
  check('panel: equity note explains the rule', !!n && n.text.includes('10 %') && n.text.includes('omkostningene'), n?.text);
  check('panel: equity note shows your equity', !!n && /Egenkapitalen din[\s\S]*50\u00a0000\u00a0kr/.test(n.text), n?.text);
  const need = num('Du trenger');
  const gap = num('Du mangler');
  check('panel: equity note rows add up', need - 50000 === gap && gap > 0, `${need} - 50000 vs ${gap}`);
  const lineAmount = Number(((await short.innerText()).match(/([\d\s\u00a0]+)\u00a0kr/)?.[1] ?? '').replace(/\D/g, ''));
  check('panel: equity note matches the line', lineAmount === gap, `${lineAmount} vs ${gap}`);
  check('panel: equity note inside the viewport', inView(n?.box), JSON.stringify(n?.box));
  const sb = await short.boundingBox();
  await page.screenshot({ path: 'e2e/out/tips/equity.png', clip: { x: 1440 - 440, y: Math.max(0, (n?.box?.y ?? sb.y) - 12), width: 440, height: Math.min(900, sb.y + sb.height + 16 - Math.max(0, (n?.box?.y ?? sb.y) - 12)) } });
  await page.mouse.move(10, 10);
  await page.waitForTimeout(300);
  await short.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(100);
  n = await finnNote();
  check('panel: keyboard focus shows the equity note', !!n && n.text.includes('Du mangler'), n?.text);
  await page.keyboard.press('Escape');
}

// ---------------- The book ----------------
const now = Date.now();
await sw.evaluate(async (now) => {
  await chrome.storage.local.set({
    'listing:400000001': { id: '400000001', kind: 'buy', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=400000001', facts: { address: 'Testveien 1', askingPrice: 4e6, totalPrice: 4.1e6 }, note: 'Fin', tags: ['strong'], overrides: {}, addedAt: now, updatedAt: now, changes: [] },
  });
}, now);
const dash = await ctx.newPage();
dash.on('pageerror', (e) => errors.push(e.message));
const id = new URL(sw.url()).host;
await dash.goto(`chrome-extension://${id}/dashboard.html#homes`);
await dash.waitForTimeout(1200);
const rm = dash.locator('button[aria-label="Fjern"]').first();
await rm.hover();
await dash.waitForTimeout(700);
const note = dash.locator('.bb-tip.is-on');
check('book: remove explains what is deleted', (await note.count()) === 1 && (await note.innerText()).includes('Du kan angre'), await note.innerText().catch(() => ''));
const nb = await note.boundingBox();
check('book: note inside the viewport', inView(nb), JSON.stringify(nb));
check('book: no title tooltips', (await dash.locator('[title]').count()) === 0);
const rb = await rm.boundingBox();
await dash.screenshot({ path: 'e2e/out/tips/book.png', clip: { x: Math.max(0, rb.x - 300), y: Math.max(0, rb.y - 110), width: 420, height: 160 } });
await dash.keyboard.press('Escape');
check('book: Escape dismisses', (await note.count()) === 0);
// A keyboard note dismissed with Escape still shows when the mouse comes.
await dash.mouse.move(5, 5);
await dash.waitForTimeout(800);
await rm.focus();
await dash.keyboard.press('Shift+Tab');
await dash.keyboard.press('Tab');
await dash.waitForTimeout(100);
check('book: keyboard focus shows the note', (await note.count()) === 1);
await dash.keyboard.press('Escape');
await dash.waitForTimeout(800);
await rm.hover();
await dash.waitForTimeout(700);
check('book: hovering after a keyboard Escape shows the note', (await note.count()) === 1);

check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
