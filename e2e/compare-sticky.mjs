// Compare: the address row stays at the top of the window while the table
// scrolls, in the PRODUCTION build, with real wheel scrolling and clicks.
// Photos keep their line, nothing shifts, no sideways scroll, light and dark.
//
//   npm run build && node e2e/compare-sticky.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedBook } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
mkdirSync('e2e/out', { recursive: true });
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

for (const scheme of ['light', 'dark']) {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
    viewport: { width: 1440, height: 800 },
    colorScheme: scheme,
    locale: 'nb-NO',
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
  // Five homes for sale (seed puts rentals at every fourth index).
  await sw.evaluate(seedBook, [8]);
  const ids = ['400000001', '400000002', '400000003', '400000005', '400000006'];
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`chrome-extension://${extId}/dashboard.html#compare=${ids.join(',')}`);
  await page.waitForSelector('.bb-cmp-head');
  await page.waitForTimeout(400);
  const s = `[${scheme}]`;

  const geo = () =>
    page.evaluate(() => {
      const r = (el) => el.getBoundingClientRect();
      const heads = [...document.querySelectorAll('.bb-cmp-heads > *')].map(r);
      const photos = [...document.querySelectorAll('.bb-cmp-photo .bb-cmp-img')].map(r);
      const firstRow = r(document.querySelector('.bb-cmp tbody tr:not(.bb-cmp-group)'));
      return {
        heads: heads.map((h) => ({ top: Math.round(h.top), h: Math.round(h.height), left: Math.round(h.left), w: Math.round(h.width) })),
        photos: photos.map((p) => ({ top: Math.round(p.top), bottom: Math.round(p.bottom), left: Math.round(p.left) })),
        firstRowTop: firstRow.top,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

  const before = await geo();
  check(`${s} five columns`, before.heads.length === 6, String(before.heads.length));
  check(`${s} photos share one line`, new Set(before.photos.map((p) => p.top)).size === 1, JSON.stringify(before.photos.map((p) => p.top)));
  check(`${s} addresses share one line, under the photos`, new Set(before.heads.map((h) => h.top)).size === 1 && before.heads[0].top >= before.photos[0].bottom, `${before.heads[0].top} vs ${before.photos[0].bottom}`);
  check(`${s} each address sits under its own photo`, before.photos.every((p, i) => Math.abs(p.left - before.heads[i + 1].left - 12) <= 1));
  check(`${s} no sideways scroll`, before.sideways <= 0, String(before.sideways));

  // Real wheel scrolling over the table.
  await page.mouse.move(700, 500);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(300);
  const after = await geo();
  const y = await page.evaluate(() => scrollY);
  check(`${s} page scrolled`, y > 400, String(y));
  check(`${s} photos scrolled away`, after.photos.every((p) => p.bottom < 0));
  check(`${s} address row stuck at the top`, after.heads.every((h) => h.top === 0), JSON.stringify(after.heads.map((h) => h.top)));
  check(`${s} address row keeps its size and columns`, after.heads.every((h, i) => h.h === before.heads[i].h && h.left === before.heads[i].left && h.w === before.heads[i].w));
  check(`${s} still no sideways scroll`, after.sideways <= 0, String(after.sideways));

  // Opaque, in the page's own paper colour, and on top of the rows below.
  const look = await page.evaluate(() => {
    const th = document.querySelector('.bb-cmp-head');
    const r = th.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + 20, r.top + 18);
    const under = document.elementFromPoint(r.left + 20, r.bottom - 2);
    return {
      bg: getComputedStyle(th).backgroundColor,
      label: getComputedStyle(document.querySelector('.bb-cmp-heads .bb-cmp-label')).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      hitLink: !!hit?.closest('.bb-cmp-head'),
      underHead: !!under?.closest('.bb-cmp-heads'),
      rule: getComputedStyle(th).boxShadow,
      dark: document.documentElement.classList.contains('bb-theme-dark') || matchMedia('(prefers-color-scheme: dark)').matches,
    };
  });
  check(`${s} stuck row is opaque paper`, look.bg === look.body && look.label === look.body && !/rgba\(.*, 0\)/.test(look.bg), `${look.bg} / ${look.body}`);
  check(`${s} stuck row covers the rows under it`, look.hitLink && look.underHead);
  check(`${s} rule under the stuck row`, /inset/.test(look.rule), look.rule);
  check(`${s} theme follows the scheme`, look.dark === (scheme === 'dark'));
  await page.screenshot({ path: `e2e/out/compare-sticky-${scheme}.png` });

  // Scrolling back: the photos return and the address row is under them again.
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(400);
  const back = await geo();
  check(`${s} back at the top, as before`, JSON.stringify(back.heads) === JSON.stringify(before.heads) && JSON.stringify(back.photos) === JSON.stringify(before.photos));

  // The remove cross still shows on a photo and works.
  await page.locator('.bb-cmp-photo').nth(4).hover();
  await page.locator('.bb-cmp-photo').nth(4).locator('.bb-cmp-x').click();
  await page.waitForFunction(() => document.querySelectorAll('.bb-cmp-head').length === 4, null, { timeout: 3000 }).catch(() => {});
  check(`${s} removing a home leaves four`, (await page.locator('.bb-cmp-head').count()) === 4 && page.url().split('=')[1].split(',').length === 4, page.url());

  // Narrow window: still sticky, still no sideways scroll.
  await page.setViewportSize({ width: 760, height: 700 });
  await page.waitForTimeout(300);
  await page.mouse.move(400, 400);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  const narrow = await geo();
  check(`${s} narrow: stuck at the top`, narrow.heads.every((h) => h.top === 0), JSON.stringify(narrow.heads.map((h) => h.top)));
  check(`${s} narrow: no sideways scroll`, narrow.sideways <= 0, String(narrow.sideways));
  check(`${s} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log(failed ? `\n${failed} FAILED` : '\nall ok');
process.exit(failed ? 1 : 0);
