// Search-page performance with a big book, on the production build.
//   load:   time until card controls are on screen, extension CPU while the page settles
//   keys:   input-to-paint of J/K (Event Timing API, real key presses), with and without Forhåndsvis
//   long:   heap and DOM nodes after 300 key moves and 40 popover/quick-look toggles (leaks)
//   writes: storage writes the session caused (counted in the service worker)
// Usage: node e2e/perf-search.mjs [seed=2000]   EXT=<dir> to measure another build.
// GUARD=1 exits non-zero when a budget below is broken (used as a perf guard).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SEED = Number(process.argv[2] ?? 2000);
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const URL = 'https://www.finn.no/realestate/homes/search.html?location=0.20061';
const BUDGET = { loadCpuMs: 160, keyP95Ms: 60, peekKeyP95Ms: 120, heapGrowMB: 6, nodesGrow: 1500, writesPerMove: 0.3 };

const ctx = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium', viewport: { width: 1600, height: 1000 }, locale: 'nb-NO',
  args: ['--lang=nb-NO', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
await sw.evaluate(seedBook, [SEED]);
// Some homes have viewings in the calendar, so clash checks have work to do.
await sw.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  const patch = {};
  for (const [k, l] of Object.entries(all)) if (k.startsWith('listing:') && Number(l.id) % 40 === 1) patch[k] = { ...l, calendar: l.facts.viewings.map((v) => v.start) };
  await chrome.storage.local.set(patch);
});
await new Promise((r) => setTimeout(r, 1500)); // background indexes
for (const p of ctx.pages()) await p.close().catch(() => {});

// Count writes from here on.
await sw.evaluate(() => {
  self.__w = { events: 0, keys: {}, bytes: 0 };
  chrome.storage.onChanged.addListener((c) => {
    self.__w.events++;
    for (const [k, v] of Object.entries(c)) {
      const key = k.startsWith('listing:') ? 'listing:*' : k;
      self.__w.keys[key] = (self.__w.keys[key] ?? 0) + 1;
      self.__w.bytes += JSON.stringify(v.newValue ?? null).length;
    }
  });
});
const writes = async () => sw.evaluate(() => { const w = self.__w; self.__w = { events: 0, keys: {}, bytes: 0 }; return w; });

const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__ev = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown') window.__ev.push({ d: e.duration, p: e.processingEnd - e.processingStart }); })
    .observe({ type: 'event', durationThreshold: 16, buffered: true });
  window.__lt = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true });
});
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });

const extSelf = (profile) => {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let us = 0;
  const fns = new Map();
  profile.samples.forEach((s, i) => {
    const cf = byId.get(s).callFrame;
    if (!cf.url.startsWith('chrome-extension://')) return;
    us += profile.timeDeltas[i] ?? 0;
    const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber}`;
    fns.set(k, (fns.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  return { ms: +(us / 1000).toFixed(1), top: [...fns].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${(v / 1000).toFixed(1)} ${k}`) };
};

// LOAD_ONLY=n: just the load, n times on fresh tabs, medians.
if (process.env.LOAD_ONLY) {
  const rows = [];
  for (let i = 0; i < Number(process.env.LOAD_ONLY); i++) {
    const p = await ctx.newPage();
    const c = await ctx.newCDPSession(p);
    await c.send('Profiler.enable');
    await c.send('Profiler.setSamplingInterval', { interval: 100 });
    await c.send('Performance.enable');
    await c.send('Profiler.start');
    await p.goto(URL, { waitUntil: 'load' });
    await p.waitForSelector('[data-boligbok="card"]', { state: 'attached', timeout: 20000 });
    await p.waitForTimeout(5000);
    const m = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    rows.push({ ...extSelf((await c.send('Profiler.stop')).profile), style: m.RecalcStyleDuration * 1000, layout: m.LayoutDuration * 1000, task: m.TaskDuration * 1000, heapMB: m.JSHeapUsedSize / 1e6 });
    await p.close();
  }
  const med = (k) => +[...rows.map((r) => r[k])].sort((x, y) => x - y)[Math.floor(rows.length / 2)].toFixed(1);
  console.log(JSON.stringify({ extCpuMs: med('ms'), styleMs: med('style'), layoutMs: med('layout'), taskMs: med('task'), heapMB: med('heapMB'), top: rows[0].top }));
  await ctx.close();
  process.exit(0);
}

// ---- load
await cdp.send('Profiler.start');
const t0 = Date.now();
await page.goto(URL, { waitUntil: 'load' });
await page.evaluate(() => document.getElementById('sp_message_container_')?.remove?.());
await page.waitForSelector('[data-boligbok="card"]', { state: 'attached', timeout: 20000 });
const uiMs = Date.now() - t0;
await page.waitForTimeout(5000);
await page.evaluate(() => document.querySelectorAll('[id^="sp_message_container"]').forEach((n) => n.remove()));
const load = { uiMs, cards: await page.locator('[data-boligbok="card"]').count(), ...extSelf((await cdp.send('Profiler.stop')).profile), longTasks: await page.evaluate(() => window.__lt.length) };
const loadWrites = await writes();

// ---- J/K
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1) : 0; };
async function presses(keys, gap) {
  await page.evaluate(() => (window.__ev = []));
  for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(gap); }
  await page.waitForTimeout(500);
  const ev = await page.evaluate(() => window.__ev);
  return { n: keys.length, slow: ev.length, p50: pct(ev.map((e) => e.d), 0.5), p95: pct(ev.map((e) => e.d), 0.95), procP95: pct(ev.map((e) => e.p), 0.95) };
}
await page.mouse.click(5, 500); // focus the page, outside cards
await cdp.send('Profiler.start');
const keys = await presses([...'jjjjjjjjjjjjjjjjjjjjkkkkkkkkkk'], 220);
const keysProf = extSelf((await cdp.send('Profiler.stop')).profile);
const keysWrites = await writes();
// With Forhåndsvis open (reads the open home and its neighbours, as a user would).
await page.keyboard.press(' ');
await page.waitForTimeout(2500);
const peekKeys = await presses([...'jjjjjkkkkk'], 900);
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
const peekWrites = await writes();

// ---- long session
const heap = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  await page.waitForTimeout(300);
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  return { heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners };
};
await cdp.send('Performance.enable');
const before = await heap();
await cdp.send('Profiler.start');
const ui = await closedUI(page);
for (let round = 0; round < 10; round++) {
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(400);
  // Tags popover open and closed, a hover note, the key card toggled.
  await ui.loc('button[aria-label="Merkelapper"]', { host: '[data-boligbok="card"]', hostIndex: 2 }).click().catch(() => {});
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await page.keyboard.press('?');
  await page.mouse.click(5, 500);
}
const longProf = extSelf((await cdp.send('Profiler.stop')).profile);
await page.waitForTimeout(1500);
const after = await heap();
const longWrites = await writes();

const result = {
  seed: SEED, load, loadWrites,
  keys, keysCpu: keysProf, keysWrites,
  peekKeys, peekWrites,
  long: { before, after, growMB: +(after.heapMB - before.heapMB).toFixed(1), nodesGrow: after.nodes - before.nodes, listenersGrow: after.listeners - before.listeners, cpu: longProf, writes: longWrites },
};
console.log(JSON.stringify(result, null, 1));
await ctx.close();

if (process.env.GUARD) {
  const fails = [];
  if (load.ms > BUDGET.loadCpuMs) fails.push(`load CPU ${load.ms} ms > ${BUDGET.loadCpuMs}`);
  if (keys.p95 > BUDGET.keyP95Ms) fails.push(`J/K p95 ${keys.p95} ms > ${BUDGET.keyP95Ms}`);
  if (peekKeys.p95 > BUDGET.peekKeyP95Ms) fails.push(`J/K with Forhåndsvis p95 ${peekKeys.p95} ms > ${BUDGET.peekKeyP95Ms}`);
  if (result.long.growMB > BUDGET.heapGrowMB) fails.push(`heap grew ${result.long.growMB} MB`);
  if (result.long.nodesGrow > BUDGET.nodesGrow) fails.push(`DOM nodes grew ${result.long.nodesGrow}`);
  const moves = 30 + 300;
  const listingWrites = (keysWrites.keys['listing:*'] ?? 0) + (longWrites.keys['listing:*'] ?? 0) + (keysWrites.keys.opened ?? 0) + (longWrites.keys.opened ?? 0);
  if (listingWrites / moves > BUDGET.writesPerMove) fails.push(`${listingWrites} writes over ${moves} key moves`);
  if (fails.length) { console.error('PERF GUARD FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('perf guard: all within budget');
}
