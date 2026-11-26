// A new install speaks the browser's language: English in an English
// browser, bokmål in a Norwegian one. Production build, the welcome tab the
// extension opens by itself. Usage: node e2e/install-language.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

for (const [lang, want, heading] of [['en_US.UTF-8', 'en', 'Welcome to'], ['nb_NO.UTF-8', 'nb', 'Velkommen til']]) {
  const env = { ...process.env, LANG: lang, LANGUAGE: lang.slice(0, 2) };
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    env,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  let welcome;
  for (let i = 0; i < 40 && !welcome; i++) {
    welcome = ctx.pages().find((p) => p.url().includes('dashboard.html'));
    if (!welcome) await sleep(250);
  }
  const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
  check(`${want}: settings start in ${want}`, settings?.locale === want, JSON.stringify(settings?.locale));
  const found = welcome ? await welcome.getByText(heading).first().waitFor({ timeout: 8000 }).then(() => true, () => false) : false;
  check(`${want}: the welcome page opens in ${want}`, found, welcome?.url());
  await ctx.close();
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
