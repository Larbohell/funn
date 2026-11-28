// Live listings for the e2e suites, picked from finn.no's own search pages
// at run time. The suites carry no listing ids of their own: listings sell
// and disappear, and ids are Finn's data, not ours.
//
//   const id = await liveListing();                         // a home for sale
//   const id = await liveListing({ section: 'project' });   // a new-build project
//   const id = await liveListing({ env: 'SECOND', skip: 1 }); // another one
//   adUrl(id, 'project')
//
// Set the env variable (LISTING by default) to a finnkode to pin a listing.

const SEARCH = {
  homes: 'homes',
  project: 'homes',
  projectsingle: 'newbuildings',
  lettings: 'lettings',
  planned: 'planned',
};
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const cache = new Map();

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'nb-NO' } });
      if (res.ok) return await res.text();
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  throw new Error(`e2e/live.mjs: could not read ${url}`);
}

/** Live finnkoder in `section`, in the order Finn lists them. */
export async function liveIds(section = 'homes', { pages = 2 } = {}) {
  const key = `${section}:${pages}`;
  if (cache.has(key)) return cache.get(key);
  const ids = [];
  for (let page = 1; page <= pages; page++) {
    const html = await get(`https://www.finn.no/realestate/${SEARCH[section] ?? section}/search.html?page=${page}`);
    for (const m of html.matchAll(new RegExp(`/realestate/${section}/ad\\.html\\?finnkode=(\\d+)`, 'g'))) if (!ids.includes(m[1])) ids.push(m[1]);
  }
  if (!ids.length) throw new Error(`e2e/live.mjs: no live ${section} listings found; set the env variable to a finnkode`);
  cache.set(key, ids);
  return ids;
}

/**
 * One live listing. `need(html)` filters on the listing page itself (say,
 * one with floor plans); candidates are read one at a time.
 */
export async function liveListing({ section = 'homes', env = 'LISTING', skip = 0, need } = {}) {
  const pinned = process.env[env];
  if (pinned) return pinned.match(/(\d{6,})/)?.[1] ?? pinned;
  const ids = await liveIds(section);
  let left = skip;
  for (const id of ids.slice(0, 20)) {
    if (need && !need(await get(adUrl(id, section)))) continue;
    if (left-- > 0) continue;
    return id;
  }
  throw new Error(`e2e/live.mjs: no live ${section} listing fits; set ${env} to a finnkode`);
}

export const adUrl = (id, section = 'homes') => `https://www.finn.no/realestate/${section}/ad.html?finnkode=${id}`;

/** Listing pages that carry floor plans. */
export const hasFloorPlans = (html) => /plantegning/i.test(html);
