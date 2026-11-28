// Writes the synthetic Finn pages the unit tests read (test/fixtures/*.html).
//
// Every listing, address, broker, photo and text in them is made up. They
// keep only the parts of a Finn page our parsers look at: the embedded
// React Router "turbo-stream" payload (window.__reactRouterContext) and the
// few visible elements the DOM fallback reads. No markup, script or text is
// copied from finn.no.
//
//   node test/fixtures/make-fixtures.mjs
//
// When Finn changes its pages, change the shapes here to match what the
// live page now carries (see src/lib/finn/*.ts for the fields we read).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const CDN = 'https://images.finncdn.no/dynamic';

/** Flat turbo-stream encoding: objects refer to entries by index, keys as "_<index>". */
function turboStream(root) {
  const data = [];
  const prims = new Map();
  const add = (v) => {
    if (v === undefined) return -1;
    if (v === null) return -7;
    if (typeof v !== 'object') {
      const key = `${typeof v}:${v}`;
      if (prims.has(key)) return prims.get(key);
      prims.set(key, data.length);
      data.push(v);
      return data.length - 1;
    }
    const at = data.length;
    data.push(null);
    if (Array.isArray(v)) data[at] = v.map(add);
    else {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[`_${add(k)}`] = add(x);
      data[at] = o;
    }
    return at;
  };
  add(root);
  return JSON.stringify(data);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page({ title, head = '', body, loaderData }) {
  const payload = JSON.stringify(`${turboStream({ loaderData })}\n`).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
${head}
</head>
<body>
<!-- Synthetic test page, not a copy of finn.no. Made by test/fixtures/make-fixtures.mjs. -->
${body}
<script>window.__reactRouterContext = { streamController: { enqueue() {} } };</script>
<script>window.__reactRouterContext.streamController.enqueue(${payload});</script>
</body>
</html>
`;
}

const kr = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} kr`;
const img = (id, n, w = 1600, h = 900, description) => ({ uri: `${CDN}/default/item/${id}/fake-photo-${String(n).padStart(2, '0')}.jpg`, width: w, height: h, description });
const plan = (id, n, description) => ({ uri: `${CDN}/default/item/${id}/fake-plan-${n}.png`, width: 1200, height: 1600, description });

// ── A home for sale ───────────────────────────────────────────────────────
const BUY_ID = 100000001;
const buyPhotos = [
  img(BUY_ID, 1, 1600, 900, 'Velkommen til Eksempelveien 12! Foto: Eksempelfoto'),
  ...Array.from({ length: 45 }, (_, i) => img(BUY_ID, i + 2, 1600, 1067, ['Stue', 'Kjøkken', 'Bad', 'Soverom', 'Utsikt', 'Hage'][i % 6])),
];
const buyPlans = [plan(BUY_ID, 1, 'Plantegning 1. etasje'), plan(BUY_ID, 2, 'Plantegning loft. Skråtak gir lavere takhøyde langs veggene.')];
const buyAd = {
  heading: 'Rekkehus med hage og utsikt, to soverom og loftsstue',
  location: { streetAddress: 'Eksempelveien 12', postalCode: '1234', postalName: 'Tenkestad', position: { lat: 59.9123, lng: 10.7456 } },
  localAreaName: 'Prøvelia',
  propertyType: 'Rekkehus',
  ownershipType: 'Selveier',
  rooms: 3,
  bedrooms: 2,
  size: { usableAreaI: 131, primary: 120 },
  plot: { area: 210 },
  constructionYear: 2001,
  energyLabel: { class: 'D', color: 'orange' },
  price: { suggestion: 3_890_000, total: 3_988_340, salesCostSum: 98_340, collectiveAssets: 2_804, municipalFees: 20_127, estateTax: 4_828 },
  sharedCost: { amount: 450, includesUnsafe: 'Brøyting, vedlikehold av fellesareal og forretningsførsel.' },
  viewings: [{ iCalendarFrom: '20261125T160000Z', iCalendarTo: '20261125T170000Z', dateIso: '2026-11-25', from: '17:00', to: '18:00' }],
  contact: [{ name: 'Kari Eksempel', company: 'Eksempel Eiendom' }],
  prospectusView: 'https://megler.example/salgsoppgave/100000001',
  cadastres: [{ municipalityNumber: 301, landNumber: 12, titleNumber: 345, sectionNumber: 6 }],
  externalAdId: 'EKS-0001',
  images: [...buyPhotos.slice(0, 20), buyPlans[0], ...buyPhotos.slice(20), buyPlans[1]],
  generalText: [
    { heading: 'Om boligen', textUnsafe: '<p>Velkommen til Eksempelveien 12, et rekkehus i et rolig, barnevennlig felt.</p><p>Boligen har en lys stue med utgang til hage, kjøkken med god benkeplass og et flislagt bad.</p>' },
  ],
  propertyInfo: [
    { heading: 'Tilstand', content: '<p>Boligen er godt vedlikeholdt. Takstmannens vurderinger står i tilstandsrapporten, som du finner i salgsoppgaven.</p>' },
  ],
};
const buyRoute = { objectData: { ad: buyAd, meta: { adId: BUY_ID, mode: 'PLAY' } }, floorPlanImages: buyPlans, interiorImages: buyPhotos.slice(1, 4) };
writeFileSync(
  join(here, 'buy-ad.html'),
  page({
    title: 'Eksempelveien 12 | Eksempel',
    head: `<meta property="og:title" content="${esc(buyAd.heading)}">\n<meta property="og:image" content="${CDN}/1280w/item/${BUY_ID}/fake-photo-01.jpg">`,
    body: `<main>
<h1 data-testid="object-title">${esc(buyAd.heading)}</h1>
<span data-testid="object-address">Eksempelveien 12, 1234 Tenkestad</span>
<div data-testid="pricing-indicative-price"><span>Prisantydning</span><span>${kr(3_890_000)}</span></div>
<dl>
<dt>Totalpris</dt><dd>${kr(3_988_340)}</dd>
<dt>Omkostninger</dt><dd>${kr(98_340)}</dd>
<dt>Felleskost/mnd.</dt><dd>${kr(450)}</dd>
<dt>Fellesformue</dt><dd>${kr(2_804)}</dd>
<dt>Kommunale avg.</dt><dd>${kr(20_127)} per år</dd>
<dt>Eiendomsskatt</dt><dd>${kr(4_828)} per år</dd>
</dl>
<dl>
<dt>Boligtype</dt><dd>Rekkehus</dd>
<dt>Eieform</dt><dd>Selveier</dd>
<dt>Soverom</dt><dd>2</dd>
<dt>Rom</dt><dd>3</dd>
<dt>Internt bruksareal</dt><dd>131 m² (BRA-i)</dd>
<dt>Byggeår</dt><dd>2001</dd>
<dt>Energimerking</dt><dd>D - Oransje</dd>
</dl>
</main>`,
    loaderData: { root: { locale: 'nb' }, 'routes/realestate/item/layout': { vertical: 'realestate' }, 'routes/realestate/item/homes-ad': buyRoute },
  }),
);

// ── A sold home, whose agent writes a condition summary ───────────────────
const SOLD_ID = 100000003;
const soldPhotos = Array.from({ length: 24 }, (_, i) => img(SOLD_ID, i + 1, 1600, 1067, i === 0 ? 'Fasade' : undefined));
const soldPlans = [1, 2, 3].map((n) => plan(SOLD_ID, n, `Plantegning ${n}. etasje`));
const soldAd = {
  heading: 'Enebolig med dobbel garasje og stor tomt',
  location: { streetAddress: 'Prøvestien 7', postalCode: '8888', postalName: 'Fiktivik', position: { lat: 68.1, lng: 15.2 } },
  propertyType: 'Enebolig',
  ownershipType: 'Selveier',
  rooms: 6,
  bedrooms: 4,
  size: { usableAreaI: 182 },
  constructionYear: 1978,
  price: { suggestion: 4_250_000, total: 4_365_000, salesCostSum: 115_000 },
  contact: [{ company: 'Eksempelmegleren' }],
  prospectusView: 'https://megler.example/salgsoppgave/100000003',
  cadastres: [{ municipalityNumber: 1508, landNumber: 7, titleNumber: 89 }],
  disposed: true,
  disposedText: 'Solgt',
  images: [...soldPhotos, ...soldPlans],
  propertyInfo: [
    {
      heading: 'Tilstandsrapport',
      content:
        '<p>Sammendrag av tilstandsrapporten:</p><p>TG2, totalt 20 stk.</p><p>TG3, totalt 2 stk.</p>' +
        '<p>Følgende bygningsdeler har fått TG3:</p><ul><li>- Våtrom: Fuktmerker rundt sluk på badet.</li><li>- Drenering: Drenering er over 40 år gammel.</li></ul>' +
        '<p>Se tilstandsrapporten for alle detaljer.</p>',
    },
  ],
};
writeFileSync(
  join(here, 'sold-ad.html'),
  page({
    title: 'Prøvestien 7 | Eksempel',
    body: `<main>
<div><span>Solgt</span></div>
<h1 data-testid="object-title">${esc(soldAd.heading)}</h1>
<span data-testid="object-address">Prøvestien 7, 8888 Fiktivik</span>
<div data-testid="pricing-indicative-price"><span>Prisantydning</span><span>${kr(4_250_000)}</span></div>
</main>`,
    loaderData: { root: { locale: 'nb' }, 'routes/realestate/item/homes-ad': { objectData: { ad: soldAd, meta: { adId: SOLD_ID, mode: 'PLAY', disposed: { value: true, label: 'Solgt' } } }, floorPlanImages: soldPlans } },
  }),
);

// ── A rental ──────────────────────────────────────────────────────────────
const RENT_ID = 100000002;
const rentAd = {
  heading: 'Hybel med egen inngang, nær sentrum',
  location: { streetAddress: 'Leiegata 4', postalCode: '3777', postalName: 'Utleiestad', position: { lat: 58.87, lng: 9.41 } },
  propertyType: 'Hybel',
  bedrooms: 2,
  size: { usable: 60 },
  price: { monthly: 10_000, deposit: 30_000, includes: 'Strøm og internett' },
  timespan: { from: '2027-01-01' },
  furnishing: 'Delvis møblert',
  animalsAllowed: true,
  contact: [{ name: 'Ola Utleier' }],
  images: Array.from({ length: 10 }, (_, i) => img(RENT_ID, i + 1)),
};
writeFileSync(
  join(here, 'rent-ad.html'),
  page({
    title: 'Leiegata 4 | Eksempel',
    body: `<main>
<h1 data-testid="object-title">${esc(rentAd.heading)}</h1>
<span data-testid="object-address">Leiegata 4, 3777 Utleiestad</span>
<dl><dt>Månedsleie</dt><dd>${kr(10_000)}</dd><dt>Depositum</dt><dd>${kr(30_000)}</dd></dl>
</main>`,
    loaderData: { root: { locale: 'nb' }, 'routes/realestate/item/lettings-ad': { objectData: { ad: rentAd, meta: { adId: RENT_ID, mode: 'PLAY' } } } },
  }),
);

// ── Search results ────────────────────────────────────────────────────────
const STREETS = ['Bjørkeveien', 'Granstien', 'Lønneveien', 'Furulia', 'Eikeveien', 'Seljeveien', 'Rognebakken', 'Hasselstien'];
const TOWNS = ['Tenkestad', 'Fiktivik', 'Prøvelia', 'Eksempelby'];

function card({ id, kind, title, address, city, area, price, small, viewing }) {
  const path = kind === 'rent' ? 'realestate/lettings' : 'realestate/homes';
  return `<article class="sf-search-ad relative">
<div class="sf-search-ad-image"><img src="${CDN}/480w/item/${id}/fake-photo-01.jpg" alt=""></div>
<div class="sf-realestate-location"><span>${esc(address)}, ${esc(city)}</span></div>
<h2 id="search-ad-${id}"><a class="sf-search-ad-link" href="/${path}/ad.html?finnkode=${id}">${esc(title)}</a></h2>
<div class="font-bold"><span>${area} m²</span><span>${kr(price)}</span></div>
<div class="text-xs s-text-subtle">${small.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
${viewing ? `<div class="mt-8"><span class="inline-block rounded-full">${esc(viewing)}</span></div>` : ''}
<div class="text-s"><span>Eksempel Eiendom</span></div>
</article>`;
}

function searchPage(kind, specials) {
  const cards = [];
  const docs = [];
  for (let i = 0; i < 52; i++) {
    const special = specials[i];
    const id = special?.id ?? (kind === 'buy' ? 200000001 : 300000001) + i;
    const area = special?.area ?? 40 + ((i * 7) % 120);
    const price = special?.price ?? (kind === 'buy' ? 2_500_000 + i * 85_000 : 9_000 + i * 250);
    const total = special?.total ?? Math.round(price * 1.025);
    const shared = special?.shared ?? 1_000 + i * 50;
    const bedrooms = special?.bedrooms ?? 1 + (i % 4);
    const type = special?.type ?? ['Leilighet', 'Rekkehus', 'Enebolig', 'Tomannsbolig'][i % 4];
    const owner = special?.owner ?? (type === 'Leilighet' ? 'Andel' : 'Selveier');
    const address = special?.address ?? `${STREETS[i % STREETS.length]} ${i + 1}`;
    const city = special?.city ?? TOWNS[i % TOWNS.length];
    const viewingAt = i % 3 === 0 ? undefined : `2026-11-${String(22 + (i % 6)).padStart(2, '0')}T${String(11 + (i % 6)).padStart(2, '0')}:00:00Z`;
    const small =
      kind === 'buy'
        ? [`Totalpris: ${kr(total)} ∙ Fellesutg.: ${kr(shared)}`, `${owner} ∙ ${type} ∙ ${bedrooms} soverom`]
        : [`Depositum: ${kr(price * 3)}`, `${type} ∙ ${bedrooms} soverom`];
    cards.push(card({ id, kind, title: special?.title ?? `${type} med ${bedrooms} soverom`, address, city, area, price, small, viewing: viewingAt ? 'Visning - 24. nov. kl. 17:00' : undefined }));
    const doc = {
      ad_id: id,
      heading: special?.title ?? `${type} med ${bedrooms} soverom`,
      local_area_name: city,
      property_type_description: type,
      owner_type_description: owner,
      number_of_bedrooms: bedrooms,
      coordinates: { lat: 59 + i / 100, lon: 10 + i / 100 },
      image: { url: `${CDN}/default/item/${id}/fake-photo-01.jpg` },
      organisation_name: 'Eksempel Eiendom',
      viewing_times: viewingAt ? [viewingAt] : [],
    };
    if (kind === 'buy') Object.assign(doc, { area_range: { size_from: special?.docArea ?? area }, price_suggestion: { amount: special?.docPrice ?? price }, price_total: { amount: special?.docTotal ?? total }, price_shared_cost: { amount: shared } });
    else Object.assign(doc, { area: { size: special?.docArea ?? area }, price_suggestion: { amount: special?.docPrice ?? price }, price_deposit: { amount: price * 3 } });
    docs.push(doc);
  }
  return page({
    title: kind === 'buy' ? 'Boliger til salgs | Eksempel' : 'Bolig til leie | Eksempel',
    body: `<main><div class="sf-search-results">\n${cards.join('\n')}\n</div></main>`,
    loaderData: { root: { locale: 'nb' }, 'routes/realestate/search': { results: { docs, metadata: { result_size: { match_count: docs.length } } } } },
  });
}

writeFileSync(
  join(here, 'buy-search.html'),
  searchPage('buy', {
    0: { id: BUY_ID, title: buyAd.heading, address: 'Eksempelveien 12', city: 'Tenkestad', area: 131, price: 3_890_000, total: 3_988_340, shared: 450, bedrooms: 2, type: 'Rekkehus', owner: 'Selveier' },
    5: { id: 100000004, area: 153, price: 5_900_000, total: 6_048_590, bedrooms: 3, type: 'Enebolig', owner: 'Selveier' },
  }),
);
writeFileSync(
  join(here, 'rent-search.html'),
  searchPage('rent', {
    0: { id: RENT_ID, area: 65, price: 17_000, bedrooms: 2, type: 'Leilighet' },
    3: { id: 100000005, area: 29, price: 17_846, bedrooms: 1, type: 'Leilighet' },
  }),
);

console.log('Wrote synthetic fixtures to', here);
