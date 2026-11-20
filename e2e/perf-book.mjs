// The book (dashboard) with a big seeded book, on the production build: how
// long common actions take until the page stops changing, the long tasks they
// cause, and how many storage writes they make.
// Usage: node e2e/perf-book.mjs [seed=2000]   EXT=<dir> for another build, GUARD=1 to enforce budgets.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const N = Number(process.argv[2] ?? 2000);
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const BUDGET = { openMs: 1200, selectAllMs: 150, toggleMs: 100, bulkMs: 3000, tagMs: 150, typeMs: 120, viewingsMs: 1500 };

const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
await ctx.route(/images\.finncdn\.no|cache\.kartverket\.no/, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await sw.evaluate(seedBook, [N]);
await sw.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  const patch = {};
  for (const [k, l] of Object.entries(all)) if (k.startsWith('listing:') && Number(l.id) % 40 === 1) patch[k] = { ...l, calendar: l.facts.viewings.map((v) => v.start) };
  await chrome.storage.local.set(patch);
  self.__w = 0;
  chrome.storage.onChanged.addListener((c) => (self.__w += Object.keys(c).length));
});
await new Promise((r) => setTimeout(r, 1500));
for (const p of ctx.pages()) await p.close().catch(() => {});
const writes = () => sw.evaluate(() => { const n = self.__w; self.__w = 0; return n; });

const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__lt = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  // Runs `fn`, then resolves with the time until the page last changed (300 ms quiet) and the long tasks meanwhile.
  window.__measure = (fn) => new Promise((done) => {
    const lt0 = window.__lt.length;
    const t0 = performance.now();
    let last = t0;
    const mo = new MutationObserver(() => (last = performance.now()));
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    Promise.resolve(fn()).then(() => {
      const tick = () => {
        if (performance.now() - last > 300) {
          mo.disconnect();
          const lts = window.__lt.slice(lt0);
          done({ ms: Math.round(last - t0), longTasks: lts.length, longestMs: Math.round(Math.max(0, ...lts)) });
        } else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  });
});
const measure = (fnSrc) => page.evaluate((src) => window.__measure(new Function(src)), fnSrc);
const out = {};

const t0 = Date.now();
await page.goto(`chrome-extension://${extId}/dashboard.html#homes`);
await page.waitForSelector('.bb-table tbody tr');
out.openMs = Date.now() - t0;
await page.waitForTimeout(800);
await writes();

out.selectAll = await measure(`document.querySelector('.bb-table thead input[type=checkbox]').click()`);
out.toggleOneOfAll = await measure(`document.querySelector('.bb-table tbody input[type=checkbox]').click()`);
out.selected = await page.locator('.bb-table tbody tr.is-selected').count();
out.bulkStrike = await measure(`document.querySelector('[data-bb-bulk=strike]').click()`);
await page.waitForTimeout(1500);
out.bulkStrike.writes = await writes();
out.undo = await measure(`[...document.querySelectorAll('.bb-toast button')].find((b) => /Angre|Undo/.test(b.textContent))?.click()`);
await page.waitForTimeout(2500);
out.undo.writes = await writes();

out.tagOpen = await measure(`document.querySelector('.bb-table tbody .bb-tags-btn').click()`);
out.tagToggle = await measure(`document.querySelector('.bb-cell-pop button.bb-mark, .bb-cell-pop button').click()`);
out.tagToggle.writes = await writes();
await page.keyboard.press('Escape');

await page.click('.bb-search input');
await page.evaluate(() => (window.__ev = []));
const typeT = [];
for (const ch of 'sogn') {
  typeT.push((await measure(`const i = document.querySelector('.bb-search input'); i.value += ${JSON.stringify(ch)}; i.dispatchEvent(new InputEvent('input', { bubbles: true }));`)).ms);
}
out.typeMs = Math.max(...typeT);
await page.fill('.bb-search input', '');
await page.waitForTimeout(500);

out.viewings = await measure(`location.hash = 'viewings'`);
out.viewingsRows = await page.locator('.bb-table tbody tr[data-bb-plan-item]').count();
out.viewingsSelectAll = await measure(`document.querySelector('.bb-table thead input[type=checkbox]').click()`);
out.viewingsToggle = await measure(`document.querySelector('.bb-table tbody input[type=checkbox]').click()`);
out.scrollToEnd = await measure(`return new Promise((r) => { let n = 0; const s = () => { window.scrollBy(0, 4000); if (++n < 30) requestAnimationFrame(s); else r(); }; s(); })`);
out.viewingsRowsAfterScroll = await page.locator('.bb-table tbody tr[data-bb-plan-item]').count();
const m = await page.evaluate(() => ({ heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), nodes: document.getElementsByTagName('*').length }));
out.heap = m;

console.log(JSON.stringify(out, null, 1));
await ctx.close();

if (process.env.GUARD) {
  const fails = [];
  const check = (name, v, max) => v > max && fails.push(`${name} ${v} ms > ${max}`);
  check('open', out.openMs, BUDGET.openMs);
  check('select all', out.selectAll.ms, BUDGET.selectAllMs);
  check('toggle one', out.toggleOneOfAll.ms, BUDGET.toggleMs);
  check('bulk strike', out.bulkStrike.ms, BUDGET.bulkMs);
  check('tag toggle', out.tagToggle.ms, BUDGET.tagMs);
  check('typing', out.typeMs, BUDGET.typeMs);
  check('viewings view', out.viewings.ms, BUDGET.viewingsMs);
  check('viewings toggle', out.viewingsToggle.ms, BUDGET.toggleMs);
  if (fails.length) { console.error('PERF GUARD FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('perf guard: all within budget');
}
