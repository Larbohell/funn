// Accessibility check of Funn's UI on finn.no: runs axe inside our
// (open, e2e-build) shadow roots on a search page and a listing, then walks
// the keyboard through the panel and reports the focus order.
// Usage: npx wxt build --mode e2e && node e2e/a11y-content.mjs [nb|en]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { adUrl, liveListing } from './live.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const locale = process.argv[2] ?? 'nb';
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3-e2e');
const axeSrc = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ctx = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  viewport: { width: 1440, height: 900 }, locale: locale === 'nb' ? 'nb-NO' : 'en-GB', timezoneId: 'Europe/Oslo',
});
const page = await ctx.newPage();
await page.waitForTimeout(800);
for (const p of ctx.pages()) if (p !== page) await p.close();
if (locale === 'en') {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  await sw.evaluate(async () => { const s = (await chrome.storage.local.get('settings')).settings ?? {}; await chrome.storage.local.set({ settings: { ...s, locale: 'en' } }); });
}
async function axe(label) {
  await page.addScriptTag({ content: axeSrc }).catch(() => {});
  const res = await page.evaluate(async () => {
    const hosts = [...document.querySelectorAll('[data-boligbok]')].filter((h) => h.shadowRoot);
    const out = [];
    for (const h of hosts) {
      const r = await window.axe.run({ include: [[h]] } , { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'], rules: { region: { enabled: false } } });
      for (const v of r.violations) for (const n of v.nodes) out.push(`${h.getAttribute('data-boligbok')} ${v.id}: ${n.target.join(' ')} :: ${n.failureSummary.split('\n').slice(1, 2).join('')}`);
    }
    return { hosts: hosts.map((h) => h.getAttribute('data-boligbok')), out };
  });
  console.log(`axe ${label} [${res.hosts.join(',')}]`, res.out.length ? '\n  ' + [...new Set(res.out)].join('\n  ') : 'clean');
}
await page.goto('https://www.finn.no/realestate/homes/search.html?location=0.20061', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
await page.evaluate(() => document.querySelector('#didomi-notice-agree-button, button[title*="Godta"]')?.click());
await axe('search');
await page.goto(adUrl(await liveListing()), { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4500);
await axe('listing');
// Keyboard walk inside the panel.
const order = await page.evaluate(() => {
  const host = [...document.querySelectorAll('[data-boligbok]')].find((h) => h.shadowRoot?.querySelector('.bb-panel'));
  const els = [...host.shadowRoot.querySelectorAll('a[href],button:not([disabled]),input,textarea,select,[tabindex]:not([tabindex="-1"])')];
  return els.filter((e) => e.offsetParent !== null).map((e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').trim().slice(0, 40)}"`);
});
console.log('panel tab order:\n  ' + order.join('\n  '));
await ctx.close();
