// Gallery cost on a listing with many photos (production build, live Finn):
// image requests and bytes the extension adds on load, when the gallery opens,
// when scrolling through it, and when stepping through the large viewer.
// Usage: LISTING=<finnkode with ~90 photos> node e2e/perf-gallery.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
import { liveListing } from './live.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const LISTING = await liveListing();
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const url = `https://www.finn.no/realestate/homes/ad.html?finnkode=${LISTING}`;

async function run(withExt) {
  const args = ['--lang=nb-NO'];
  if (withExt) args.push(`--disable-extensions-except=${ext}`, `--load-extension=${ext}`);
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args, viewport: { width: 1440, height: 900 }, locale: 'nb-NO' });
  if (withExt) { await (ctx.serviceWorkers()[0] ?? ctx.waitForEvent('serviceworker')); await new Promise((r) => setTimeout(r, 800)); for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close(); }
  const page = await ctx.newPage();
  const img = { n: 0, kb: 0, urls: new Map() };
  page.on('requestfinished', async (r) => {
    if (r.resourceType() !== 'image' || !r.url().includes('finncdn')) return;
    img.n++; img.urls.set(r.url(), (img.urls.get(r.url()) ?? 0) + 1);
    const s = await r.sizes().catch(() => null); if (s) img.kb += Math.max(0, s.responseBodySize) / 1024;
  });
  const take = (label) => { const o = { imgs: img.n, KB: Math.round(img.kb), dup: [...img.urls.values()].filter((c) => c > 1).length }; img.n = 0; img.kb = 0; console.log(`${withExt ? 'ext ' : 'base'} ${label.padEnd(22)}`, JSON.stringify(o)); };
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(4000);
  // Take Finn's cookie dialog out of the way (without answering it) so it doesn't cover our UI.
  await page.evaluate(() => { for (const el of document.querySelectorAll('[id^="sp_message_container"]')) el.remove(); document.documentElement.classList.remove('sp-message-open'); document.documentElement.style.overflow = ''; });
  take('listing load');
  if (withExt) {
    const ui = await closedUI(page);
    const G = (sel, o) => ui.loc(`.bb-g ${sel}`, o);
    const btn = ui.loc('.bb-panel .bb-photo-btns button', { hasText: 'Se alle bilder' });
    const n = Number((await btn.innerText()).match(/\((\d+)\)/)?.[1]);
    const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const t0 = Date.now();
    await btn.click();
    for (let i = 0; i < 50 && !(await ui.loc('.bb-g').count()); i++) await page.waitForTimeout(100);
    await page.waitForTimeout(2000);
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    console.log(`gallery with ${n} photos opened in ~${Date.now() - t0 - 2000} ms; script ${((m1.ScriptDuration - m0.ScriptDuration) * 1000).toFixed(0)} ms, layout ${((m1.LayoutDuration - m0.LayoutDuration) * 1000).toFixed(0)} ms, +${m1.Nodes - m0.Nodes} nodes`);
    take('gallery open');
    for (let y = 0; y < 40; y++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(100); }
    await page.waitForTimeout(2000);
    take('gallery scrolled');
    await G('.bb-g-tile .bb-g-open').nth(40).click();
    for (let i = 0; i < 30 && !(await G('.bb-g-big').count()); i++) await page.waitForTimeout(100);
    if (!(await G('.bb-g-big').count())) console.log('viewer did not open');
    await page.waitForTimeout(1500);
    take('viewer open');
    for (let i = 0; i < 10; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250); }
    await page.waitForTimeout(1500);
    take('viewer, 10 steps');
  }
  await ctx.close();
}
await run(false);
await run(true);
