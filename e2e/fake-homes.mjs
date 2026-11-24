// Store screenshots: made-up homes on Finn's real pages.
//
// Real listings carry other people's photos, addresses and names, so the store
// shots must not show them. This rewrites Finn's search and listing pages on
// their way into the browser: every listing gets a made-up address, heading,
// area and broker, its photos become our own AI-generated pictures (from
// `store/photos/`, see its README), and the broker's people, phone numbers and
// logo are replaced. Finn's page frame stays as it is.
//
// The extension reads the rewritten pages like any other, so the book,
// compare, map and viewings show the made-up homes too. Coordinates are moved
// in storage (fakeCoords) since they are numbers deep in Finn's data.
//
//   const fake = await fakeFinn(ctx, { photos: 'store/photos' });
//   fake.leaks(text)  -> real strings found in some text (should be none)
//   fake.aiKeys       -> photo keys served with an AI-generated picture
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { extractLoaderData } from '../src/lib/finn/stream.ts';

/** One photo's identity, whatever size the URL asks for (as src/lib/finn/media.ts). */
export const photoKey = (uri) => uri.replace(/\/dynamic\/[a-z0-9]+\//i, '/dynamic/default/').split('?')[0];

// Made-up streets (none of them exist in Kartverket's address register), in
// the town each photo looks like. `crumbs` is Finn's place trail on a listing.
const BUY = [
  { photo: 'home-2', street: 'Kobberslagergata 7', area: 'Løren', postcode: '0588', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9295, lng: 10.7998, plans: ['plan-1'], titles: ['Nyere leilighet med solrik balkong | Heis | Parkering i kjeller | Felles takterrasse', 'Lys og moderne leilighet i nytt bygg | Balkong mot gården | Heis'] },
  { photo: 'home-1', street: 'Vognmakergata 14 B', area: 'Grünerløkka', postcode: '0553', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9236, lng: 10.7583, plans: ['plan-1'], titles: ['Sjarmerende leilighet i bygård fra 1890 | Høye takhøyder | Peis | Vestvendt balkong', 'Klassisk bygårdsleilighet ved trikken | Stukkatur | Rolig mot bakgården'] },
  { photo: 'home-5', street: 'Linhagen 23', area: 'Byåsen', postcode: '7022', city: 'Trondheim', crumbs: ['Trøndelag', 'Trondheim'], lat: 63.4155, lng: 10.3540, plans: ['plan-2'], titles: ['Barnevennlig rekkehus med hage og carport | Rolig blindvei', 'Endeleilighet i rekke | Egen hage | Carport'] },
  { photo: 'home-6', street: 'Furuknausen 4', area: 'Hinna', postcode: '4020', city: 'Stavanger', crumbs: ['Rogaland', 'Stavanger'], lat: 58.9172, lng: 5.7404, plans: ['plan-2'], titles: ['Arkitekttegnet enebolig fra 1974 blant furutrær | Stor tomt | Solrik terrasse', 'Enebolig i stille strøk | Store vindusflater | Hage med svaberg'] },
  { photo: 'home-4', street: 'Tømrerbakken 9', area: 'Nordnes', postcode: '5005', city: 'Bergen', crumbs: ['Vestland', 'Bergen'], lat: 60.3990, lng: 5.3135, plans: ['plan-2'], titles: ['Idyllisk trehus i brosteinsgate | Bakhage | Nyoppusset bad', 'Sjarmerende trehus i gammel bydel | Uteplass | Gangavstand til sentrum'] },
  { photo: 'home-7', street: 'Skogvokterstien 2', area: 'Tromsøya', postcode: '9010', city: 'Tromsø', crumbs: ['Troms', 'Tromsø'], lat: 69.6620, lng: 18.9420, plans: ['plan-2'], titles: ['Rødt hus med fjellutsikt | Vedovn | Skiløypene rett utenfor døren', 'Koselig enebolig med utsikt mot fjellene | Garasje | Barnevennlig'] },
  { photo: 'home-8', street: 'Murmestergata 5', area: 'Tøyen', postcode: '0561', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9157, lng: 10.7731, plans: ['plan-1'], titles: ['Lys leilighet i murgård | Sentralt | Lave felleskostnader', 'Leilighet i rolig murgård | Kort vei til T-bane og parker'] },
  { photo: 'home-3', street: 'Fjordglimtveien 11', area: 'Hjellestad', postcode: '5259', city: 'Bergen', crumbs: ['Vestland', 'Bergen'], lat: 60.2560, lng: 5.2420, plans: ['plan-2'], titles: ['Hvit sveitservilla med fjordutsikt | Stor hage | Terrasse med kveldssol', 'Enebolig med panoramautsikt over fjorden | Solrik tomt | Dobbel garasje'] },
];
// Which photos fit which kind of home.
const POOLS = { flat: ['home-1', 'home-2', 'home-8'], house: ['home-3', 'home-6', 'home-7'], row: ['home-5', 'home-4'], twin: ['home-4', 'home-5'], rent: ['home-8', 'home-1', 'home-2'] };
const RENT = [
  { photo: 'home-8', street: 'Murmestergata 3', area: 'Tøyen', postcode: '0561', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9160, lng: 10.7720, plans: ['plan-1'], titles: ['Lys hybel i murgård | Sentralt | Strøm og internett inkludert', 'Hybel nær T-banen | Møblert | Ledig nå'] },
  { photo: 'home-1', street: 'Vognmakergata 6', area: 'Grünerløkka', postcode: '0553', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9229, lng: 10.7571, plans: ['plan-1'], titles: ['Leilighet i bygård | Balkong | Kort vei til trikken', 'Lys leilighet med høye vinduer | Rolig gate'] },
  { photo: 'home-2', street: 'Kobberslagergata 19', area: 'Løren', postcode: '0588', city: 'Oslo', crumbs: ['Oslo', 'Oslo'], lat: 59.9301, lng: 10.8012, plans: ['plan-1'], titles: ['Nyere leilighet med balkong | Heis | Ledig fra 1. januar', 'Moderne leilighet | Balkong | Garasjeplass kan leies'] },
];
// Made-up brokers (no such firms in Brønnøysundregistrene) and their people.
const BROKERS = [
  { name: 'Lysthus Eiendomsmegling', agent: 'Mari Haugen', phone: '900 12 345', tint: '#e9e2d3', ink: '#3b3a33' },
  { name: 'Fjelltun Megling', agent: 'Jonas Berg', phone: '900 23 456', tint: '#dfe6e1', ink: '#23413a' },
  { name: 'Hjemlig Megling', agent: 'Sara Lunde', phone: '900 34 567', tint: '#e6e0e6', ink: '#3d3245' },
];
const CAPTIONS = [
  'Stue med fiskebensparkett og vedovn',
  'Åpent kjøkken med plass til spisebord',
  'Flislagt bad med dusjnisje og varmekabler',
  'Soverom under skråtak med takvindu',
  'Balkong med kveldssol',
  'Entré med god plass til yttertøy',
];

const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const jsonEsc = (s) => JSON.stringify(s).slice(1, -1);
/** Every way a string can sit in Finn's HTML: text, attribute, JSON, JSON in a JS string. */
const uEsc = (s) => s.replace(/&/g, '\\u0026').replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
/** Every way a string can sit in Finn's HTML: text, attribute, JSON, JSON in a JS string, \u-escaped. */
const variants = (s) => {
  const base = [s, htmlEsc(s), s.replace(/&/g, '&amp;'), jsonEsc(s), jsonEsc(jsonEsc(s)), jsonEsc(htmlEsc(s)), jsonEsc(s.replace(/&/g, '&amp;'))];
  const more = base.flatMap((v) => [uEsc(v), jsonEsc(uEsc(v))]);
  return [...base, ...more];
};
const streetName = (address) => address.replace(/\s+\d+\s*[A-Za-z]?$/, '').trim();

/**
 * Finn's place trail on a listing ("Eiendom / Bolig til salgs / Oslo / Oslo")
 * from the third crumb on: in the page's markup, and in its data, where the
 * labels are shared strings, so each crumb gets a string of its own.
 */
function rewriteCrumbs(html, crumbs) {
  // Markup: the links to place searches inside the first <nav>.
  const nav = html.indexOf('<nav');
  const navEnd = nav < 0 ? -1 : html.indexOf('</nav>', nav);
  if (navEnd > 0) {
    let i = 0;
    const part = html.slice(nav, navEnd).replace(/(href="\/realestate\/[a-z]+\/search\.html\?location=[^"]*"[^>]*>)([^<]+)(<\/a>)/g, (m, a, _t, b) => (i < crumbs.length ? a + htmlEsc(crumbs[i++]) + b : m));
    html = html.slice(0, nav) + part + html.slice(navEnd);
  }
  // Data: the first turbo-stream chunk.
  const marker = 'streamController.enqueue(';
  const at = html.indexOf(marker);
  if (at < 0) return html;
  const start = at + marker.length;
  let end = start + 1;
  while (end < html.length && html[end] !== '"') end += html[end] === '\\' ? 2 : 1;
  let payload;
  try { payload = JSON.parse(html.slice(start, end + 1)); } catch { return html; }
  const nl = payload.indexOf('\n');
  const first = nl < 0 ? payload : payload.slice(0, nl);
  let data;
  try { data = JSON.parse(first); } catch { return html; }
  const kb = data.indexOf('breadcrumbs'), kl = data.indexOf('label');
  if (kb < 0 || kl < 0) return html;
  const holder = data.find((o) => o && typeof o === 'object' && !Array.isArray(o) && `_${kb}` in o);
  const items = holder && data[holder[`_${kb}`]];
  if (!Array.isArray(items)) return html;
  items.slice(2).forEach((idx, j) => {
    const item = data[idx];
    if (j >= crumbs.length || !item || typeof item !== 'object') return;
    data.push(crumbs[j]);
    item[`_${kl}`] = data.length - 1;
  });
  const text = JSON.stringify(data) + (nl < 0 ? '' : payload.slice(nl));
  const literal = JSON.stringify(text).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return html.slice(0, start) + literal + html.slice(end + 1);
}

function* walk(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 40) return;
  yield o;
  for (const v of Object.values(o)) yield* walk(v, depth + 1);
}

// Where each picture sits in store/listing-images/.
const FILES = { home: ['covers', /^0?(\d+)-/], inside: ['gallery', /^\d+-0?(\d+)-/], plan: ['floor-plans', null] };

export async function fakeFinn(ctx, { photos = 'store/listing-images', log = () => {} } = {}) {
  const dir = resolve(photos);
  const files = {};
  for (const [kind, [sub, re]] of Object.entries(FILES)) {
    const list = existsSync(`${dir}/${sub}`) ? readdirSync(`${dir}/${sub}`).filter((f) => TYPES[extname(f).toLowerCase()]).sort() : [];
    list.forEach((f, i) => {
      const n = re ? Number(f.match(re)?.[1]) : i + 1;
      if (n) files[`${kind}-${n}`] = { path: `${dir}/${sub}/${f}`, type: TYPES[extname(f).toLowerCase()] };
    });
  }
  // Smaller copies for Finn's smaller sizes, so pages load as fast as Finn's
  // own: python3 with Pillow when there is one, else the originals.
  const cache = mkdtempSync(join(tmpdir(), 'funn-photos-'));
  const WIDTHS = [240, 480, 960];
  try {
    const job = Object.entries(files).map(([n, f]) => [n, f.path]);
    execFileSync('python3', ['-I', '-c', `
import json, sys
from PIL import Image
for name, path in json.loads(sys.argv[1]):
    im = Image.open(path).convert('RGB')
    for w in ${JSON.stringify(WIDTHS)}:
        c = im.copy(); c.thumbnail((w, w * 2))
        c.save(f"${cache}/{name}-{w}.jpg", quality=86)
`, JSON.stringify(job)], { stdio: 'ignore' });
  } catch { /* originals it is */ }
  const asset = (name, want = 9999) => {
    const f = files[name];
    if (!f) return null;
    const w = WIDTHS.find((x) => x >= want);
    const small = w && `${cache}/${name}-${w}.jpg`;
    return small && existsSync(small) ? { path: small, type: 'image/jpeg' } : f;
  };
  const ids = new Map(); // finnkode -> identity
  const byKey = new Map(); // photo key -> asset name
  const galleries = new Map(); // finnkode -> Set of keys in its gallery
  const logos = new Map(); // logo key -> broker
  const real = new Set(); // real strings we replaced, for the leak check
  const fakes = new Set([...BUY, ...RENT].flatMap((i) => [i.street, ...i.titles, i.area, i.city]).concat(CAPTIONS, BROKERS.flatMap((b) => [b.name, b.agent])));
  const aiKeys = new Set();

  const uses = {}; // `${kind}:${photo}` -> homes given it so far
  let made = 0;
  /** A made-up home for a listing, its photo matching the kind of home it is. */
  const firms = new Map(); // real firm -> made-up broker, so a firm's logo and name agree
  const brokerFor = (org) => {
    if (typeof org !== 'string' || !org.trim()) return BROKERS[made % BROKERS.length];
    if (!firms.has(org)) firms.set(org, BROKERS[firms.size % BROKERS.length]);
    return firms.get(org);
  };
  const sameAs = new Map(); // real heading -> photo: units of one project share a heading
  function identity(id, kind, type = '', org, heading) {
    if (ids.has(id)) return ids.get(id);
    const cat = kind === 'rent' ? 'rent' : /enebolig/i.test(type) ? 'house' : /rekkehus/i.test(type) ? 'row' : /tomanns/i.test(type) ? 'twin' : 'flat';
    const pool = heading && sameAs.has(heading) ? [sameAs.get(heading)] : POOLS[cat];
    const photo = pool.reduce((best, p) => ((uses[`${kind}:${p}`] ?? 0) < (uses[`${kind}:${best}`] ?? 0) ? p : best), pool[0]);
    const round = uses[`${kind}:${photo}`] ?? 0;
    uses[`${kind}:${photo}`] = round + 1;
    const base = (kind === 'rent' ? RENT : BUY).find((t) => t.photo === photo);
    // The same photo again: another house number, a little further off.
    const street = round ? `${streetName(base.street)} ${17 + round * 6}` : base.street;
    if (heading) sameAs.set(heading, photo);
    const ident = { ...base, id, kind, cat, round, street, title: base.titles[round % base.titles.length], broker: brokerFor(org), lat: base.lat + round * 0.004, lng: base.lng - round * 0.006 };
    made++;
    ids.set(id, ident);
    return ident;
  }

  function rewrite(html, url) {
    const ld = extractLoaderData(html);
    if (!ld) return html;
    const kind = /\/lettings\//.test(url) ? 'rent' : 'buy';
    let crumbs = null; // the listing's place trail, set below
    const long = []; // [real, fake]: replaced wherever they appear
    const quoted = []; // short words: only as whole JSON strings or text nodes
    // `track`: worth checking that it never shows (place names are not).
    const add = (list, from, to, track = true) => {
      if (typeof from !== 'string' || !from.trim() || from === to) return;
      list.push([from, to]);
      if (track && from.length >= 5 && !fakes.has(from)) real.add(from);
    };

    // Search results (and the promoted "home of the week").
    for (const o of walk(ld)) {
      if (typeof o.heading !== 'string' || typeof o.location !== 'string') continue;
      const id = String(o.ad_id ?? o.id ?? '');
      if (!/^\d+$/.test(id)) continue;
      const ident = identity(id, kind, o.property_type_description, o.organisation_name, o.heading);
      if (typeof o.canonical_url === 'string') ident.url ??= o.canonical_url;
      add(long, o.heading, ident.title);
      add(long, o.location, `${ident.street}, ${ident.city}`);
      const [addr] = o.location.split(',');
      if (addr && addr.trim().length > 5) add(long, addr.trim(), ident.street);
      add(long, o.organisation_name, ident.broker.name);
      add(quoted, o.local_area_name, ident.area, false);
      const urls = [o.image?.url, ...(Array.isArray(o.image_urls) ? o.image_urls : [])].filter((u) => typeof u === 'string');
      urls.forEach((u, i) => {
        const k = photoKey(u);
        if (!byKey.has(k)) byKey.set(k, i === 0 ? ident.photo : `inside-${((i - 1) % 6) + 1}`);
      });
      if (o.logo?.url) logos.set(photoKey(o.logo.url), ident.broker);
    }

    // A listing page.
    for (const route of Object.values(ld)) {
      const ad = route?.objectData?.ad;
      if (!ad) continue;
      const id = String(route.objectData?.meta?.adId ?? '');
      if (!/^\d+$/.test(id)) continue;
      const ident = identity(id, kind, String(ad.propertyType ?? ad.property_type ?? ''));
      add(long, ad.title, ident.title);
      add(long, ad.heading, ident.title);
      const loc = ad.location ?? {};
      if (typeof loc.streetAddress === 'string') {
        add(long, loc.streetAddress, ident.street);
        const name = streetName(loc.streetAddress);
        if (name.length >= 5) add(long, name, streetName(ident.street));
      }
      add(quoted, loc.postalCode, ident.postcode, false);
      add(quoted, ad.localAreaName, ident.area, false);
      add(quoted, loc.postalName, ident.city, false);
      crumbs = [...ident.crumbs, ident.area];
      const plans = new Set((route.floorPlanImages ?? ad.floorPlanImages ?? []).map((p) => p?.uri && photoKey(p.uri)).filter(Boolean));
      const gallery = new Set(plans);
      let inside = 0, plan = 0;
      (ad.images ?? []).forEach((img, i) => {
        if (!img?.uri) return;
        const k = photoKey(img.uri);
        gallery.add(k);
        let name, cap;
        if (plans.has(k)) { name = ident.plans[plan++ % ident.plans.length]; cap = 'Plantegning'; }
        else if (i === 0) { name = ident.photo; cap = `Velkommen til ${ident.street}!`; }
        else { const j = inside++ % 6; name = `inside-${j + 1}`; cap = CAPTIONS[j]; }
        byKey.set(k, name);
        add(long, img.description, cap, typeof img.description === 'string' && img.description.length >= 20);
      });
      for (const p of route.floorPlanImages ?? []) if (p?.uri && !byKey.has(photoKey(p.uri))) byKey.set(photoKey(p.uri), ident.plans[plan++ % ident.plans.length]);
      galleries.set(id, gallery);
      // Every firm logo on the page (profile box, branded top strip) is this broker's.
      for (const m of html.matchAll(/https:\/\/images\.finncdn\.no\/[^"'\s\\]*(?:\/logo\/|company-profile)[^"'\s\\]*/g)) logos.set(photoKey(m[0]), ident.broker);
      // The broker's people.
      for (const c of Array.isArray(ad.contact) ? ad.contact : []) {
        add(long, c?.name, ident.broker.agent);
        add(long, c?.email, `${ident.broker.agent.split(' ')[0].toLowerCase()}@eksempel.no`);
        for (const tel of [c?.mobile, c?.phone]) if (typeof tel === 'string') add(long, tel, ident.broker.phone);
      }
      // The broker's profile box (an HTML string of its own).
      const profile = route.companyProfile?.content;
      if (typeof profile === 'string') {
        const unesc = (t) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        const text = (re) => [...profile.matchAll(re)].map((m) => unesc(m[1].trim())).filter(Boolean);
        for (const org of text(/<h2[^>]*>([^<]+)<\/h2>/g)) add(long, org, ident.broker.name);
        for (const who of text(/<h3[^>]*>([^<]+)<\/h3>/g)) add(long, who, ident.broker.agent);
        for (const who of text(/alt="Bilde av megler ([^"]+)"/g)) add(long, who, ident.broker.agent);
        for (const tel of text(/href="tel:[^"]*">([^<]+)</g)) add(long, tel, ident.broker.phone);
        for (const tel of text(/href="tel:([^"]+)"/g)) add(long, tel, '+4790012345');
        for (const tag of text(/<\/h2><div[^>]*>([^<]+)<\/div>/g)) add(long, tag, 'Vi finner hjemmet ditt.');
        for (const src of text(/<img[^>]+src="([^"]+\/logo\/[^"]+)"/g)) logos.set(photoKey(src), ident.broker);
        // The firm's web address.
        for (const host of text(/https?:\/\/(?:www\.)?([a-z0-9-]+)\.no\//g)) {
          if (/^(finn|finncdn)$/.test(host) || host.length < 5) continue;
          // Only as web addresses: a firm's name can be an everyday word.
          const brand = host[0].toUpperCase() + host.slice(1);
          const to = ident.broker.name.split(' ')[0];
          add(long, `${brand}.no`, `${to}.no`, false);
          add(long, `${host}.no`, `${to.toLowerCase()}.no`, false);
        }
      }
      // Photographers credited in captions ("Foto: XBolig").
      for (const img of ad.images ?? []) {
        const m = typeof img?.description === 'string' && img.description.match(/Foto:\s*([^\n.]+)/);
        if (m && m[1].trim().length > 2) add(long, m[1].trim(), 'Studio Lys');
      }
    }

    // Firms named in logo descriptions ("Logo for Firma AS.").
    for (const m of html.matchAll(/alt="Logo for ([^"]+?)\.?"/g)) {
      const firm = m[1].replace(/&amp;/g, '&').trim();
      if (firm.length > 2) add(long, firm, brokerFor(firm).name);
    }
    long.sort((a, b) => b[0].length - a[0].length);
    for (const [from, to] of long) {
      const vs = variants(from), ts = variants(to);
      vs.forEach((v, i) => { html = html.split(v).join(ts[i]); });
    }
    for (const [from, to] of quoted) {
      const vs = variants(from), ts = variants(to);
      vs.forEach((v, i) => {
        for (const q of ['"', '\\"', '\\\\\\"']) html = html.split(q + v + q).join(q + ts[i] + q);
        html = html.split('>' + v + '<').join('>' + ts[i] + '<');
      });
    }
    if (crumbs) html = rewriteCrumbs(html, crumbs);
    log(`rewrote ${url.replace(/^https:\/\/www\.finn\.no/, '')}: ${long.length + quoted.length} strings`);
    return html;
  }

  // Finn's search and listing pages, whether loaded as a page or fetched by
  // the extension (saving from a card, quick look, photo browsing, re-checks).
  await ctx.route((u) => u.hostname === 'www.finn.no' && /\/realestate\/[^?]*(search|ad)\.html/.test(u.pathname), async (route) => {
    const req = route.request();
    if (!['document', 'fetch', 'xhr'].includes(req.resourceType())) return route.continue();
    let res;
    try { res = await route.fetch(); } catch { return route.abort(); }
    const headers = { ...res.headers() };
    if (!/html/.test(headers['content-type'] ?? '')) return route.fulfill({ response: res });
    delete headers['content-length'];
    delete headers['content-encoding'];
    route.fulfill({ status: res.status(), headers, body: rewrite(await res.text(), req.url()) });
  });

  const neutral = (a, b) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice"><rect width="300" height="200" fill="${a}"/><rect y="120" width="300" height="80" fill="${b}"/></svg>`;
  const person = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 100 100"><rect width="100" height="100" fill="#d9d4ca"/><circle cx="50" cy="40" r="17" fill="#b5ad9f"/><path d="M18 100c2-22 15-33 32-33s30 11 32 33z" fill="#b5ad9f"/></svg>';
  const wordmark = (b) => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="120" viewBox="0 0 360 120"><rect width="360" height="120" fill="${b.tint}"/><text x="180" y="72" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${b.name.length > 18 ? 30 : 36}" fill="${b.ink}">${b.name.replace(/&/g, '&amp;')}</text></svg>`;

  await ctx.route(/images\.finncdn\.no|maptiles\.finncdn\.no/, (route) => {
    const req = route.request();
    if (req.resourceType() !== 'image' && !/\.(jpe?g|png|webp)(\?|$)/.test(req.url())) return route.continue();
    const url = req.url();
    const key = photoKey(url);
    const svg = (body) => route.fulfill({ contentType: 'image/svg+xml', body });
    if (/maptiles\./.test(url)) return svg(neutral('#e4e0d6', '#d6d1c4'));
    if (/\/logo\/|company-profile/.test(url)) return svg(wordmark(logos.get(key) ?? BROKERS[0]));
    let name = byKey.get(key);
    if (!name) {
      const m = url.match(/\/(\d{3})\/(\d{3})\/(\d{3})_[^/]+$/);
      const id = m && m.slice(1).join('');
      const ident = id && ids.get(id);
      // A picture of a listing we know whose gallery doesn't hold it: the
      // broker's portrait.
      if (ident && galleries.get(id) && !galleries.get(id).has(key)) return svg(person);
      if (ident) name = ident.photo;
    }
    const file = name && asset(name, Number(url.match(/\/dynamic\/(\d+)w\//)?.[1] ?? 9999));
    if (!file) return svg(neutral('#c9c2b4', '#a9a294'));
    aiKeys.add(key);
    route.fulfill({ contentType: file.type, body: readFileSync(file.path) });
  });

  return {
    aiKeys,
    identities: ids,
    /** The listing page of the home that gets the gallery photos. */
    galleryListing() {
      // The Bergen villa when today's results gave one, else another house,
      // else any home for sale (a fixed finnkode goes stale and 404s).
      // Only plain homes-for-sale pages: a new-build project's finnkode 404s there.
      const all = [...ids.values()].filter((i) => i.kind === 'buy' && !i.round && (!i.url || /\/realestate\/homes\/ad/.test(i.url)));
      // GALLERY_SKIP=n passes over the first n picks (one whose own text leaks).
      const ranked = [...all.filter((i) => i.photo === 'home-3'), ...all.filter((i) => i.cat === 'house' && i.photo !== 'home-3'), ...all.filter((i) => i.cat !== 'house')];
      const pick = ranked[Number(process.env.GALLERY_SKIP ?? 0)];
      return pick && `https://www.finn.no/realestate/homes/ad.html?finnkode=${pick.id}`;
    },
    /** Listing pages of homes that got each of these photos first. */
    firstWith(photos) {
      return photos.map((p) => [...ids.values()].find((i) => i.kind === 'buy' && i.photo === p && !i.round)).filter(Boolean).map((i) => `https://www.finn.no/realestate/homes/ad.html?finnkode=${i.id}`);
    },
    /** Real strings (addresses, names, headings) found in `text`. */
    leaks(text) {
      const out = [];
      for (const s of real) if (s.length >= 5 && text.includes(s)) out.push(s);
      return out;
    },
    /** Moves the saved homes to their made-up addresses' coordinates. */
    async fakeCoords(page) {
      const coords = Object.fromEntries([...ids.values()].map((i) => [i.id, [i.lat, i.lng]]));
      await page.evaluate(async (coords) => {
        const all = await chrome.storage.local.get(null);
        const out = {};
        for (const [k, v] of Object.entries(all)) {
          if (!k.startsWith('listing:') || !v?.facts) continue;
          const c = coords[k.slice(8)] ?? coords[v.id];
          if (!c) continue;
          out[k] = { ...v, facts: { ...v.facts, lat: c[0], lng: c[1] } };
        }
        await chrome.storage.local.set(out);
      }, coords);
    },
  };
}
