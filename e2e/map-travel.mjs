// Map and travel time, end to end in the PRODUCTION build with real clicks,
// against live finn.no, Kartverket's tiles and Entur's journey planner.
//
//   npm run build && node e2e/map-travel.mjs
//
// Checks that nothing reaches Entur before the user turns travel time on,
// that the map shows one dot per followed home in its tag colour, and that
// travel times appear in the map card, Homes, Compare and the listing panel.
// Screenshots go to e2e/out/map/.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { closedUI } from './closed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

// Lets Playwright see the service worker's own requests (journeys to Entur).
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const ext = resolve(process.env.EXT ?? '.output/chrome-mv3');
const scheme = process.env.SCHEME ?? 'light';
mkdirSync('e2e/out/map', { recursive: true });
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--lang=nb-NO'],
  viewport: { width: 1440, height: 900 },
  locale: 'nb-NO',
  colorScheme: scheme,
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 1000));
for (const p of ctx.pages()) if (p.url().startsWith('chrome-extension')) await p.close();
// One-time questions answered, so they don't cover the cards (two photos, calendar, background check).
await sw.evaluate(() => chrome.storage.local.set({ settings: { locale: 'nb', aim: 'buy', guideDone: true, twinPhotos: 'two', calendarAsked: true, autoCheckAsked: true } }));
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
const watch = (p) => {
  p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && /Content Security Policy|Refused/.test(m.text()) && errors.push(`CSP: ${m.text()}`));
};
watch(page);
const ui = await closedUI(page);

const entur = [];
ctx.on('request', (r) => r.url().startsWith('https://api.entur.io/') && entur.push({ url: r.url(), method: r.method(), body: r.postData() ?? '' }));

const store = () => sw.evaluate(() => chrome.storage.local.get(null));
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}
async function until(fn, ms = 4000, p = page) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v || Date.now() > end) return v;
    await p.waitForTimeout(150);
  }
}
async function go(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (const f of page.frames()) {
    const b = f.locator('button:has-text("Godta alle")');
    if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(1500);
}

// ---------------- Follow three homes from a search, with real clicks ----------------
await go('https://www.finn.no/realestate/homes/search.html?location=0.20061');
const CARD = '[data-boligbok="card"]';
const card = (i) => ui.loc('.bb-card', { host: CARD, hostIndex: i });
const tagsUsed = ['Sterk kandidat', 'Kanskje', null];
for (let i = 1; i <= 3; i++) {
  const tag = tagsUsed[i - 1];
  await card(i).loc('button[aria-label="Merkelapper"]').click();
  await page.waitForTimeout(300);
  if (tag) await ui.loc('.bb-pop .bb-mark', { hasText: tag }).click();
  else {
    // No tag: write a quick note instead, so the home is followed but untagged.
    await page.mouse.click(30, 450);
    await card(i).loc('button[aria-label="Notat"]').click();
    await page.waitForTimeout(300);
    await page.keyboard.type('Sjekk solforhold');
    await page.waitForTimeout(1200);
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(400);
  await page.mouse.click(30, 450);
  await page.waitForTimeout(300);
}
const homes = await until(async () => {
  const all = Object.values(await store()).filter((v) => v && v.id && v.facts);
  return all.length >= 3 && all;
}, 6000);
check('three homes followed from search cards', homes?.length >= 3, `${homes?.length ?? 0}`);
check('homes from cards carry coordinates', homes?.every((l) => typeof l.facts.lat === 'number'), JSON.stringify(homes?.map((l) => [l.facts.lat, l.facts.lng])));

// ---------------- The map ----------------
const dash = await ctx.newPage();
watch(dash);
await dash.goto(`chrome-extension://${extId}/dashboard.html#map`);
await dash.waitForSelector('.bb-map');
check('the map is a view inside Boliger, not a tab', (await dash.locator('.bb-nav a[href="#map"]').count()) === 0 && (await dash.locator('.bb-nav a[aria-current="page"]').innerText()) === 'Boliger');
check('an old #map link opens Boliger in map view', (await dash.locator('[data-bb-view="map"]').getAttribute('aria-pressed')) === 'true' && (await dash.locator('.bb-homes .bb-map').count()) === 1);
check('tiles load from Kartverket', await until(async () => (await dash.locator('.bb-map-tiles img.is-loaded').count()) > 3, 10000, dash), `${await dash.locator('.bb-map-tiles img.is-loaded').count()} tiles`);
check('tiles are the grey topo map', (await dash.locator('.bb-map-tiles img').first().getAttribute('src')).startsWith('https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/'));
const dots = dash.locator('.bb-map-dot');
check('one dot per followed home', (await dots.count()) === homes.length, `${await dots.count()} dots`);
const colours = await dots.evaluateAll((els) => els.map((e) => e.dataset.color ?? 'none').sort());
check('dots take the tag colour', JSON.stringify(colours) === JSON.stringify(['green', 'none', 'yellow']), colours.join(','));
check('legend names the tags', (await dash.locator('.bb-map-keys').innerText()).includes('Sterk kandidat'));
check('Kartverket is credited', (await dash.locator('.bb-map-credit').innerText()).includes('Kartverket'));
await until(async () => (await dash.locator('.bb-map-tiles img:not(.is-loaded)').count()) === 0, 10000, dash);
await dash.screenshot({ path: `e2e/out/map/map-${scheme}.png` });

// Open a home's card (the last dot is drawn on top: two homes in one building can share a spot)
await dots.last().click();
check('clicking a dot opens its card', await until(async () => (await dash.locator('.bb-map-card').count()) === 1, 2000, dash));
const label = await dots.last().getAttribute('aria-label');
check('card shows the address', (await dash.locator('.bb-map-card-addr').innerText()).includes(label.split(',')[0]), label);
await dash.locator('.bb-map-card-sel input').click();
check('a home can be picked to compare from its card', (await dots.last().getAttribute('data-selected')) === 'true' && (await dash.locator('.bb-selbar').count()) === 1);
await dash.locator('[data-bb-view="list"]').click();
check('the pick carries over to the list', (await dash.locator('.bb-table tr.is-selected').count()) === 1);
await dash.locator('[data-bb-view="map"]').click();
await dash.locator('.bb-selbar button', { hasText: 'Fjern valg' }).click();
await dash.waitForSelector('.bb-map-dot');
// Boliger's tag filter applies to the map too.
await dash.locator('.bb-tf', { hasText: 'Sterk kandidat' }).click();
check('the tag filter applies to the map', await until(async () => (await dots.count()) === 1, 6000, dash), `${await dots.count()} dots`);
await dash.locator('.bb-tf', { hasText: 'Sterk kandidat' }).click();
check('clearing the filter brings every home back', await until(async () => (await dots.count()) === homes.length, 2000, dash));
// The last dot is drawn on top (two homes in one building share a spot).
await dots.last().click();
await dash.locator('.bb-map-card-x').click();
check('card closes', (await dash.locator('.bb-map-card').count()) === 0);

// Zoom and pan
const srcBefore = await dash.locator('.bb-map-tiles img').first().getAttribute('src');
const zBefore = Number(srcBefore.split('/webmercator/')[1].split('/')[0]);
await dash.locator('button[aria-label="Zoom inn"]').click();
const zAfter = Number((await dash.locator('.bb-map-tiles img').first().getAttribute('src')).split('/webmercator/')[1].split('/')[0]);
check('zoom in button zooms', zAfter === zBefore + 1, `${zBefore} → ${zAfter}`);
// Back to all homes first: zoomed in, every dot can be out of view.
await dash.locator('button[aria-label="Vis alle boligene"]').click();
await dash.waitForTimeout(300);
const box = await dash.locator('.bb-map').boundingBox();
const dotBefore = await dots.last().boundingBox();
await dash.mouse.move(box.x + 200, box.y + 200);
await dash.mouse.down();
await dash.mouse.move(box.x + 300, box.y + 260, { steps: 6 });
await dash.mouse.up();
const dotAfter = await dots.last().boundingBox().catch(() => null);
check('dragging pans the map', dotAfter && Math.abs(dotAfter.x - dotBefore.x - 100) < 3 && Math.abs(dotAfter.y - dotBefore.y - 60) < 3, JSON.stringify([dotBefore?.x, dotAfter?.x]));
await dash.locator('button[aria-label="Vis alle boligene"]').click();
await dash.locator('.bb-map').focus();
await dash.keyboard.press('-');
const zKey = Number((await dash.locator('.bb-map-tiles img').first().getAttribute('src')).split('/webmercator/')[1].split('/')[0]);
check('keyboard − zooms out', zKey === zBefore - 1, `${zBefore} → ${zKey}`);

// ---------------- Travel time: opt-in ----------------
check('nothing sent to Entur before opting in', entur.length === 0, `${entur.length} requests`);
const setup = dash.locator('.bb-travel-setup');
check('opt-in says what is sent to Entur', (await setup.innerText()).includes('sender vi posisjonen til boligene og stedene dine, og adressene du søker etter, til Entur'));
await setup.locator('button', { hasText: 'Slå på reisetid' }).click();
await dash.waitForTimeout(400);
await setup.locator('.bb-place--new input[type="text"]').fill('');
await setup.locator('.bb-place--new input[type="text"]').pressSequentially('jobb');
await setup.locator('.bb-place--new input[type="search"]').click();
await setup.locator('.bb-place--new input[type="search"]').pressSequentially('Karl Johans gate 1', { delay: 30 });
check('address search suggests places', await until(async () => (await setup.locator('.bb-place-hits li').count()) > 0, 6000, dash));
check('address search went to Entur geocoder', entur.some((r) => r.url.includes('/geocoder/v1/autocomplete')));
await setup.locator('.bb-place-hits li').first().click();
const travel = await until(async () => (await store()).travel?.places?.length === 1 && (await store()).travel, 3000);
check('place is saved with its name', travel?.places[0]?.label === 'jobb' && typeof travel.places[0].lat === 'number', JSON.stringify(travel));
check('travel time is on', travel?.enabled === true);
await dash.screenshot({ path: `e2e/out/map/travel-setup-${scheme}.png`, fullPage: true });

await dash.waitForTimeout(1500);
const journeysNow = () => entur.filter((r) => r.url.includes('/journey-planner/') && r.method === 'POST').length;
check('the map asks Entur for no home until one is opened', journeysNow() === 0, `${journeysNow()} journeys`);
check('map shows the saved place', await until(async () => (await dash.locator('.bb-map-place-label').innerText()) === 'jobb', 2000, dash));
await dots.last().click();
check('map card shows the travel time', await until(async () => /\d+ min til jobb/.test(await dash.locator('.bb-map-card .bb-travel').innerText()), 6000, dash), await dash.locator('.bb-map-card').innerText().catch(() => ''));
check('opening a home asks Entur for that home only', journeysNow() === 1, `${journeysNow()} journeys`);
await until(async () => (await dash.locator('.bb-map-tiles img:not(.is-loaded)').count()) === 0, 10000, dash);
await dash.screenshot({ path: `e2e/out/map/map-card-${scheme}.png` });

// Homes and Compare
await dash.locator('.bb-nav a[href="#homes"]').click();
check('Homes has a travel column', await until(async () => (await dash.locator('th', { hasText: 'Reisetid' }).count()) === 1, 3000, dash));
check('Homes shows minutes', await until(async () => (await dash.locator('.bb-travel-col').allInnerTexts()).filter((x) => /\d+ min|\d+ t/.test(x)).length >= 2, 3000, dash), (await dash.locator('.bb-travel-col').allInnerTexts()).join(' | '));
const cache = await until(async () => {
  const c = (await store()).travelCache;
  return c && Object.keys(c).length >= homes.length && c;
}, 20000);
check('Entur works out a time for every home in Homes', !!cache, JSON.stringify(cache));
const journeys = entur.filter((r) => r.url.includes('/journey-planner/') && r.method === 'POST');
console.log('     journey bodies seen:', journeys.map((r) => r.body.length).join(','));
check('journey requests carry only coordinates and a time', journeys.length > 0 && journeys.every((r) => {
  if (!r.body) return true; // Playwright can't always read a service worker's request body; unit tests cover it.
  const v = JSON.parse(r.body).variables;
  return Object.keys(v).sort().join() === 'dt,from,to' && !r.body.includes('jobb') && !r.body.includes('Karl');
}), `${journeys.length} journeys`);
await dash.locator('th button', { hasText: 'Reisetid' }).click();
const sorted = await dash.locator('.bb-travel-col').allInnerTexts();
const mins = sorted.map((x) => { const h = x.match(/(\d+) t/); const m = x.match(/(\d+) min/); return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0); });
check('sorting by travel time puts the shortest first', mins.every((m, i) => i === 0 || m >= mins[i - 1]), mins.join(','));
await dash.screenshot({ path: `e2e/out/map/homes-${scheme}.png` });
const boxes = dash.locator('.bb-sel-col input[type="checkbox"]');
await boxes.nth(0).click();
await boxes.nth(1).click();
await dash.locator('.bb-selbar button.bb-btn--primary').click();
check('Compare shows travel to the place', await until(async () => (await dash.locator('.bb-cmp th', { hasText: 'Reise til jobb' }).count()) === 1, 3000, dash));
await dash.screenshot({ path: `e2e/out/map/compare-${scheme}.png` });

// Listing panel on finn.no
const first = homes[0];
await go(first.url);
check('panel shows travel time', await until(async () => /\d+ (min|t).* til jobb/.test(await ui.loc('.bb-panel .bb-p-travel').innerText()), 8000), await ui.loc('.bb-panel .bb-p-travel').innerText().catch(() => 'none'));
await page.screenshot({ path: `e2e/out/map/panel-${scheme}.png` });

// Route details: the line opens to show the journey, asking Entur the same
// journey again (the same coordinates and morning, nothing more).
const isTrip = (r) => r.url.includes('journey-planner') && r.method === 'POST' && r.body;
const tripsBefore = entur.filter(isTrip).map((r) => JSON.parse(r.body).variables);
const sentForRoute = entur.length;
const toggle = ui.loc('.bb-panel .bb-travel-toggle');
check('travel line can be opened', (await toggle.count()) === 1);
await toggle.click();
check('route details appear', await until(async () => (await ui.loc('.bb-panel .bb-route-legs li').count()) >= 2, 10000));
const routeText = await ui.loc('.bb-panel .bb-route').innerText().catch(() => '');
check('route says when to leave', /^\d\d[:.]\d\d/.test(routeText.trim()), routeText.slice(0, 120));
check('route ends at the place', routeText.includes('Fremme ved jobb'), routeText);
check('route explains the morning it assumes', routeText.includes('fremme kl. 8 en vanlig hverdag'));
check('toggle says it is open', (await toggle.getAttribute('aria-expanded')) === 'true');
const routeReqs = entur.slice(sentForRoute).filter(isTrip);
check('route asked Entur once', routeReqs.length === 1, `${routeReqs.length}`);
const rv = routeReqs[0] ? JSON.parse(routeReqs[0].body).variables : null;
check(
  'route sent the same coordinates and time as a travel-time request',
  !!rv && Object.keys(rv).sort().join() === 'dt,from,to' && tripsBefore.some((v) => JSON.stringify(v) === JSON.stringify(rv)),
  JSON.stringify(rv),
);
await page.screenshot({ path: `e2e/out/map/route-${scheme}.png`, clip: { x: 1440 - 380, y: 0, width: 380, height: 900 } });
await toggle.click();
check('route closes again', (await ui.loc('.bb-panel .bb-route').count()) === 0);
await toggle.click();
check('reopening is instant, no new request', (await ui.loc('.bb-panel .bb-route-legs').count()) === 1 && entur.slice(sentForRoute).filter(isTrip).length === 1);

// ---------------- Turning it off ----------------
await dash.goto(`chrome-extension://${extId}/dashboard.html#map`);
await dash.locator('.bb-travel-setup button', { hasText: 'Slå av reisetid' }).click();
const off = await until(async () => { const s = await store(); return s.travel?.enabled === false && !s.travelCache && s; }, 3000);
check('turning off stops travel time and forgets the times', !!off);
check('places stay saved for next time', off?.travel?.places?.length === 1);
const sentBefore = entur.length;
await go(first.url);
await page.waitForTimeout(1500);
check('panel shows no travel time when off', (await ui.loc('.bb-panel .bb-p-travel').count()) === 0);
check('nothing sent to Entur after turning off', entur.length === sentBefore, `${entur.length - sentBefore} new`);

check('no page errors or CSP violations', errors.length === 0, errors.join(' | '));
await ctx.close();
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
