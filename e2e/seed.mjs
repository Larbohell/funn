// Realistic book seed for perf harnesses: run inside the extension's service
// worker via sw.evaluate(seedBook, [n]). Homes are spread over Oslo, about half
// not re-checked for over three days (as with a big book and the hourly
// re-check budget), some sold, some with pinned photos and moved notes.
export async function seedBook([n, photos = []]) {
  const b = {}; const now = Date.now(); const streets = ['Testveien', 'Sognsveien', 'Thereses gate', 'Kirkeveien', 'Ullevålsveien', 'Trondheimsveien'];
  for (let i = 0; i < n; i++) {
    const id = String(400000000 + i);
    const img = (k) => (photos.length ? photos[(i + k) % photos.length] : `https://images.finncdn.no/dynamic/default/x${i}-${k}.jpg`);
    b['listing:' + id] = { id, kind: i % 4 ? 'buy' : 'rent', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=' + id,
      facts: { title: 'Lys og romslig leilighet med balkong og utsikt ' + i, address: `${streets[i % streets.length]} ${1 + (i % 120)} B, H0${(i % 5) + 1}01`, postalCode: '04' + String(i % 90).padStart(2, '0'), city: 'Oslo', localArea: 'Sagene', propertyType: 'Leilighet', ownershipType: 'Andel', rooms: 3, bedrooms: 2, area: 60 + (i % 50), floor: 2, constructionYear: 1930, energyLabel: 'D', askingPrice: 4e6 + i * 1000, totalPrice: 4.1e6 + i * 1000, salesCosts: 12000, sharedDebt: 300000, sharedCostMonthly: 3500, rentMonthly: 15000, deposit: 45000, status: i % 11 ? 'active' : 'sold', imageUrl: img(0), broker: 'Megler AS', lat: 59.9 + (i % 97) / 1000, lng: 10.7 + (i % 89) / 1000, viewings: [{ start: new Date(now + (i % 9) * 864e5).toISOString() }] },
      note: 'Fin utsikt, men sjekk støy fra veien. '.repeat(4), tags: i % 3 ? ['strong'] : ['maybe'], overrides: {}, addedAt: now - i * 1e6, updatedAt: now, checkedAt: now - (i % 10) * 864e5,
      ...(i % 5 === 0 ? { photos: { pinned: [1, 2, 3].map((k) => ({ uri: img(k), w: 1280, h: 960 })), hidden: [] } } : {}),
      changes: Array.from({ length: 4 }, (_, k) => ({ at: now - k * 864e5, field: 'askingPrice', from: 4e6 + k, to: 4e6 + k + 1 })), ...(i % 7 === 0 ? { rejected: { at: now } } : {}) };
  }
  await chrome.storage.local.set(b);
  return JSON.stringify(await chrome.storage.local.get(null)).length;
}
