# Store listing

Everything needed to publish Boligbok on the Chrome Web Store and Firefox Add-ons (AMO).

| What | Where |
| --- | --- |
| Packages | `npm run zip` → `.output/boligbok-<version>-chrome.zip`; `npm run zip:firefox` → `-firefox.zip` and `-sources.zip` (AMO asks for sources because the code is bundled) |
| Name, short description | `src/brand.ts`, `public/_locales/{en,nb}/messages.json` |
| Long description | `listing.en.md`, `listing.nb.md` |
| Icon | `public/icon/128.png` (from `assets/icon.svg`, `node e2e/icons.mjs`) |
| Screenshots, 1280×800 | `screenshots/{en,nb}/`, numbered in upload order. Chrome takes 5 (1 to 5), AMO takes all 7. Made from `PLACEHOLDERS=1 SCALE=2 node e2e/tour.mjs <nb|en> light` at 1440×900, top frame scaled to 1280×800 (search = `16-search-struck`). With PLACEHOLDERS the harness draws neutral shapes for Finn's and agents' photos and logos, and leaves Finn's ad slots blank in the picture (the extension itself never hides ads) |
| Promo tiles | `promo/small-tile-*.png` (440×280), `promo/marquee-*.png` (1400×560), from `node e2e/store-tiles.mjs` |
| Privacy policy | `../PRIVACY.md`; the stores need it at a public URL |

## Answers for the forms

**Category:** Chrome: Productivity (or Tools). AMO: Shopping (or Other).

**Single purpose (Chrome):** Help people house hunting on finn.no keep track of and weigh up the homes they look at: private notes, tags, monthly cost estimates, viewings, a map and travel time for those listings, and a side-by-side comparison. Every feature serves that one purpose.

**Permission justifications (Chrome):**
- `storage`: saves the user's notes, tags, the listings they follow and their settings, locally.
- `alarms`: schedules a background re-check of saved listings every 12 hours to spot price changes and sold homes. Off until the user says yes (asked the first time they save a home).
- Host `https://www.finn.no/*`: shows the notebook panel and card controls on finn.no real estate pages, greys out homes the user ruled out wherever else finn.no shows them (front page, recommendations, favourites), re-reads the user's followed listings for changes, reads a listing page once when the user saves it from the search results or opens its photos in the book, and reads a listing page when the user asks for a quick look from the search results (plus, while that quick look stays open, the home right before and after it in the list, at most two pages, one at a time), and reads a listing page when the user presses the photo arrow on that search card or clicks its photo to open the photo viewer (first press only; then the next one or two photos of that home are fetched from images.finncdn.no). No other sites.
- Remote code: none. All code ships in the package.
- No other permissions. The map loads image tiles from `cache.kartverket.no` and opt-in travel time calls `api.entur.io`; both are public, CORS-enabled services, so they need no host permission, only the CSP entries in `wxt.config.ts`.

**Data usage (Chrome):** Tick **Location** only. Explain: "Only if the user turns on travel time: the coordinates of homes they follow and of up to two places they save (e.g. work), and the address text they search for, are sent to Entur's public journey planner (api.entur.io) to work out travel time by public transport. Nothing is sent to the developer." No other data types: Google Calendar / Outlook links (off by default; the .ics file is the default) are pages the user opens with their own click, carry only the viewing's address, time and Finn link, never the user's notes, and are not sent by the extension. Certify that data is not sold, not used for unrelated purposes and not used for creditworthiness.

**AMO data collection:** declared in the manifest as `data_collection_permissions: { required: ['none'], optional: ['locationInfo'] }`. Firefox asks for `locationInfo` when the user turns on travel time in the book, and it is released when they turn it off.

**Test notes for reviewers:** No account needed. `web-ext lint` reports two `innerHTML` warnings in the bundles: both are Preact's own support for `dangerouslySetInnerHTML`, which Boligbok never uses (the sources zip shows no `innerHTML` or `dangerouslySetInnerHTML` in our code). Open https://www.finn.no/realestate/homes/search.html, open any listing: the panel appears on the right. Click the toolbar icon to open the book. The Map tab shows followed homes on Kartverket's map; travel time (Entur) is off until you press "Turn on travel time" there.
