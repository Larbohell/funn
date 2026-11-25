// Up/Down (next/previous home) and Left/Right (photos of that home) must be
// ours whenever focus is not in a text field or one of Finn's open lists, and
// must never scroll the page. Store build, real clicks and real key presses,
// live finn.no. Checks each key's defaultPrevented after the whole dispatch.
//
//   npm run build && node e2e/arrow-keys.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  ignoreDefaultArgs: ['--hide-scrollbars'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  timezoneId: 'Europe/Oslo',
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
// Keep the one-time two-photo question off the cards these checks use.
await sw.evaluate(() => chrome.storage.local.set({ settings: { twinPhotos: 'two' } }));
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
const page = ctx.pages()[0] ?? (await ctx.newPage());
const ui = await closedUI(page);
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${String(detail).slice(0, 300)})` : ''}`);
}
const CARD = 'article:has(> [data-boligbok="card"])';
const OVER = '[data-boligbok="overlay"]';
const kbd = () => page.locator('article[data-bb-kbd] a.sf-search-ad-link').getAttribute('id', { timeout: 500 }).catch(() => '');

async function search(retry = false) {
  await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 40; i++) {
    const n = await page.evaluate(() => {
      const d = document.querySelectorAll('[id^="sp_message_container"]');
      d.forEach((e) => e.remove());
      return d.length;
    });
    if (n) break;
    await page.waitForTimeout(200);
  }
  await page.evaluate(() => {
    for (const el of [document.documentElement, document.body]) {
      el.classList.remove('sp-message-open');
      el.style.overflow = '';
      el.style.position = '';
    }
    window.__keys = [];
    // Read after the whole dispatch: was the browser's own action (scroll) stopped?
    window.addEventListener('keydown', (e) => setTimeout(() => window.__keys.push({ key: e.key, prevented: e.defaultPrevented, active: document.activeElement?.tagName + (document.activeElement?.getAttribute('role') ? '[' + document.activeElement.getAttribute('role') + ']' : '') + (document.activeElement?.type ? '(' + document.activeElement.type + ')' : '') })), true);
  });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 50 && (await page.locator('[data-boligbok="card"]').count()) < 10; i++) await page.waitForTimeout(200);
  // Now and then live Finn serves a page our cards never get onto: load it again once.
  if ((await page.locator('[data-boligbok="card"]').count()) < 10 && !retry) return search(true);
}

/** Presses a key and reports whether it was ours (prevented, no page scroll). */
async function press(key) {
  await page.evaluate(() => (window.__keys = []));
  const before = await page.evaluate(() => [scrollX, scrollY]);
  await page.keyboard.press(key);
  await page.waitForTimeout(120);
  const rec = (await page.evaluate(() => window.__keys))[0];
  await page.waitForTimeout(900);
  const after = await page.evaluate(() => [scrollX, scrollY]);
  return { prevented: !!rec?.prevented, active: rec?.active, before, after };
}

async function downIsOurs(name) {
  const r = await press('ArrowDown');
  check(`${name}: Down moves to a home, not the page`, r.prevented && !!(await kbd()), JSON.stringify(r));
  const r2 = await press('ArrowRight');
  check(`${name}: Right steps photos, not the page`, r2.prevented && r2.after[0] === r2.before[0], JSON.stringify(r2));
}
async function reset() {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

await search();
// Left/Right before any home has the keys, on a page a wide ad has made
// wider than the window (sideways scrollbar): photos, never the page.
await page.evaluate(() => {
  const w = document.createElement('div');
  w.id = 'wide-ad';
  w.style.cssText = 'width:2400px;height:10px';
  document.body.append(w);
});
await page.waitForTimeout(300);
check('page scrolls sideways (wide ad stand-in)', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
{
  const r = await press('ArrowRight');
  const id = await kbd();
  check('fresh page: Right steps the first home on screen, not the page', r.prevented && r.after[0] === 0 && !!id, JSON.stringify(r));
  const r2 = await press('ArrowLeft');
  check('fresh page: Left too', r2.prevented && r2.after[0] === 0, JSON.stringify(r2));
}
await reset();
await page.evaluate(() => document.getElementById('wide-ad')?.remove());
await downIsOurs('fresh page');
await reset();

// Right on the card under the pointer, when no home has the keys.
{
  const card = page.locator(CARD).nth(4);
  await card.scrollIntoViewIfNeeded();
  const want = await card.locator('a.sf-search-ad-link').getAttribute('id');
  const bx = await card.boundingBox();
  await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height - 20);
  await page.waitForTimeout(300);
  const r = await press('ArrowRight');
  check('Right steps the home under the pointer', r.prevented && (await kbd()) === want, `${await kbd()} vs ${want}`);
  await page.mouse.move(1430, 890);
}
await reset();

// A filter checkbox in Finn's filter column (focus stays on it after the click).
const box = page.locator('input[type=checkbox]:visible').first();
if (await box.count()) {
  await box.scrollIntoViewIfNeeded();
  await box.click({ force: true });
  await page.waitForTimeout(3000);
  // Finn redraws the results after a filter change; let it finish first.
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1000);
  if (await page.evaluate(() => document.activeElement?.type === 'checkbox')) {
    await downIsOurs('after clicking a filter checkbox');
    await page.locator('input[type=checkbox]:visible').first().focus();
    const r = await press(' ');
    check('Space on a focused checkbox is left to it', !r.prevented, JSON.stringify(r));
  } else console.log('     (filter click reloaded the page; checkbox focus covered below)');
  await reset();
  await search();
} else check('found a filter checkbox', false);

// A plain click on empty page space.
await page.mouse.click(1420, 500);
await page.waitForTimeout(300);
await downIsOurs('after a click on empty space');
await reset();

// Finn's heart on a card.
const heart = page.locator(`${CARD} button`).first();
if (await heart.count()) {
  await heart.focus();
  await downIsOurs('with focus on a Finn button in a card');
  await reset();
}
// Finn's card link focused (Tab onto it).
await page.locator(`${CARD} a.sf-search-ad-link`).nth(2).focus();
await downIsOurs('with focus on a card link');
await reset();

// One of our own card buttons, then wheel scroll.
await page.locator(CARD).nth(3).scrollIntoViewIfNeeded();
const ours = ui.loc('button', { host: '[data-boligbok="card"]', hostIndex: 3 });
await ours.first().click();
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.mouse.wheel(0, 600);
await page.waitForTimeout(600);
await downIsOurs('after one of our card buttons and a wheel scroll');
await reset();

// The quick look open and closed again.
await press('ArrowDown');
await page.keyboard.press(' ');
await page.waitForTimeout(1200);
await page.keyboard.press(' ');
await page.waitForTimeout(400);
await downIsOurs('after opening and closing Forhåndsvis');
await reset();

// Every focusable Finn element outside lists: none may let Down scroll.
const list = await page.evaluate(() => {
  const els = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')];
  return els
    .map((el, i) => (el.dataset.bbArrowProbe = String(i), el))
    .filter((el) => el.offsetParent !== null && !el.closest('[data-boligbok]'))
    .map((el) => ({ i: el.dataset.bbArrowProbe, tag: el.tagName, type: el.type || '', role: el.getAttribute('role') || '', in: el.closest('[role]')?.getAttribute('role') || '' }));
});
const kinds = new Map();
for (const e of list) {
  const k = `${e.tag}/${e.type}/${e.role}/${e.in}`;
  if (!kinds.has(k)) kinds.set(k, e);
}
for (const [k, e] of kinds) {
  const took = await page.evaluate((i) => {
    (document.activeElement)?.blur?.();
    const el = document.querySelector(`[data-bb-arrow-probe="${i}"]`);
    el?.focus({ preventScroll: true });
    return !!el && document.activeElement === el;
  }, e.i);
  // Some of Finn's custom elements (w-button) take no focus themselves.
  if (!took) { console.log(`     ${k}: takes no focus, skipped`); continue; }
  const r = await press('ArrowDown');
  const textish = /^(INPUT|TEXTAREA|SELECT)$/.test(e.tag) && !/^(checkbox|radio|button|submit|reset)$/.test(e.type);
  const owner = /listbox|menu|combobox|slider|spinbutton|radiogroup|tablist|tree|grid/.test(e.role + e.in) || e.type === 'radio' || e.type === 'range';
  // A custom element can hand focus on to a select inside it: judge what really has focus.
  const landed = /^(SELECT|TEXTAREA)/.test(r.active ?? '') || (/^INPUT/.test(r.active ?? '') && !/(checkbox|button|submit|reset)\)$/.test(r.active));
  if (textish || owner || landed) console.log(`     ${k}: left alone (${r.prevented ? 'taken' : 'not taken'})`);
  else check(`focus on ${k}: Down is ours`, r.prevented, JSON.stringify(r));
  await reset();
}

// Picked a home, then scrolled away from it: Down and Up carry on from what is
// on screen (the top home mostly in view) instead of jumping back (Lars 2026-11-25).
{
  await search();
  await page.locator('body').click({ position: { x: 1420, y: 500 } });
  await press('ArrowDown');
  const first = await kbd();
  for (const [key, dy] of [['ArrowDown', 2600], ['ArrowUp', 1400]]) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(1200);
    const y0 = await page.evaluate(() => scrollY);
    const top = await page.evaluate(() => {
      const as = [...document.querySelectorAll('article:has(> [data-boligbok="card"])')].filter((a) => a.offsetParent && !a.hasAttribute('data-bb-struck'));
      const a = as.find((a) => { const r = a.getBoundingClientRect(); return (r.top + r.bottom) / 2 > 80; });
      return a?.querySelector('a.sf-search-ad-link')?.id ?? '';
    });
    const r = await press(key);
    const now = await kbd();
    check(`after scrolling away, ${key} picks the top home on screen`, r.prevented && now === top && now !== first, `${now} vs ${top}`);
    check(`…and the page hardly moves`, Math.abs(r.after[1] - y0) < 450, `${y0} -> ${r.after[1]}`);
  }
  await reset();
}

// N writes a note on the picked home: its note sheet opens with the cursor in
// it, keys typed there are text (X doesn't rule out), Esc finishes.
{
  await search();
  await page.locator('body').click({ position: { x: 1420, y: 500 } });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  const id = ((await kbd()).match(/\d+/) || [])[0];
  // Quickly after Down, while the card is still scrolling in.
  await page.keyboard.press('n');
  await page.waitForTimeout(1500);
  const dbg = await page.evaluate(() => ({ y: scrollY, kbd: document.querySelector('article[data-bb-kbd]')?.getBoundingClientRect().top, act: document.activeElement?.tagName + '.' + document.activeElement?.className }));
  check('N opens the note sheet', (await ui.loc('.bb-pop textarea').count()) === 1, JSON.stringify({ id, ...dbg }));
  await page.keyboard.type('Fin utsikt x');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  check('Esc closes the note sheet', (await ui.loc('.bb-pop').count()) === 0);
  const l = await sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `listing:${id}`);
  check('the note is saved on that home, all of it, and N/X were typed as text', l?.note === 'Fin utsikt x' && !l?.rejected, JSON.stringify({ note: l?.note, rejected: l?.rejected }));
  const list = (await ui.loc('.bb-keys-list', { host: OVER }).innerText().catch(() => '')).replace(/\n/g, ' ');
  check('key card shows N for a note', /N\s*Skriv et notat/.test(list), list);
  // Enter saves and closes the sheet; Shift+Enter is a new line (Lars 2026-11-23).
  const url0 = page.url();
  await page.keyboard.press('n');
  await page.waitForTimeout(800);
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Bratt trapp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  check('Enter closes the note sheet', (await ui.loc('.bb-pop').count()) === 0);
  check('…and does not open the listing', page.url() === url0, page.url());
  const l2 = await sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `listing:${id}`);
  check('Shift+Enter made a new line, Enter saved it', l2?.note === 'Fin utsikt x\nBratt trapp', JSON.stringify(l2?.note));
}

// Enter opens the listing; O no longer does (Lars 2026-11-23), and the key card says Enter.
{
  const list = (await ui.loc('.bb-keys-list', { host: OVER }).innerText().catch(() => '')).replace(/\n/g, ' ');
  check('key card shows Enter for opening the listing', /Enter\s*Åpne annonsen/.test(list) && !/\bO\s*Åpne annonsen/.test(list), list);
  check('key card has no Esc row', !/Esc/.test(list), list);
  await page.locator('body').click({ position: { x: 1420, y: 500 } });
  await press('ArrowDown');
  const url0 = page.url();
  await page.keyboard.press('o');
  await page.waitForTimeout(1500);
  check('O does not open the listing', page.url() === url0, page.url());
  const want = await kbd();
  await page.keyboard.press('Enter');
  await page.waitForURL(/finnkode=/, { timeout: 8000 }).catch(() => {});
  check('Enter opens the listing the keys are on', page.url().includes(`finnkode=${(want.match(/\d+/) || [])[0]}`), `${page.url()} vs ${want}`);
}

await ctx.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
