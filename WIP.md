# Work in progress: Boligbok v1 start

Unfinished. Nothing here builds yet (no entrypoints).

Done so far:
- WXT + Preact + Vitest scaffold (`package.json`, `wxt.config.ts`), name in `src/brand.ts`
- Data model ready for auto-tracking: `src/lib/types.ts`, `src/lib/tracking.ts`, `src/lib/store.ts`
- Cost models (buy annuity loan + rent) and loan math with effective rate: `src/lib/cost.ts`, `src/lib/loan.ts`
- Finn parsers: `src/lib/finn/` (URL classify, listing page, search cards)
- nb/en strings: `src/lib/i18n.ts`; notebook-style design tokens: `src/styles/ui.css`

Finn page structure (from Sep/Oct 2025 saved pages, not verified live):
- Listing and search pages embed data as `window.__remixContext = {...}` in an inline script.
- Listing: `state.loaderData["routes/realestate+/_item+/homes.ad[.html]"].objectData` has `ad` (price.suggestion/total/salesCostSum/collectiveDebt, sharedCost.amount, size.usableAreaI, location.position.lat/lng, viewings[].iCalendarFrom, disposed/disposedText) and `meta` (mode PLAY = active, PAUSE = inactive, disposed.value = sold).
- Visible facts are `dt`/`dd` pairs; `data-testid` hooks like `object-address`, `pricing-*`, `info-*`.
- Search cards: `article.sf-search-ad`, heading `h2#search-ad-<finnkode>`, links `ad.html?finnkode=`; embedded `results.docs[]` with price_suggestion, price_total, price_shared_cost, area_range, coordinates.
- No rental samples captured yet; rental field names in the parser are guesses.

Next: content script (listing panel, card controls), dashboard, tests against live fixtures.
