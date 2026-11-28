# Store listing

Everything needed to publish Funn on the Chrome Web Store and Firefox Add-ons (AMO).

| What | Where |
| --- | --- |
| Packages | `npm run zip` → `.output/funn-<version>-chrome.zip`; `npm run zip:firefox` → `-firefox.zip` and `-sources.zip` (AMO asks for sources because the code is bundled) |
| Name, short description | `src/brand.ts`, `public/_locales/{en,nb}/messages.json` |
| Long description | `listing.en.md`, `listing.nb.md` |
| Icon | `public/icon/128.png` (brass key on green, from `assets/icon.svg`, `node e2e/icons.mjs`; promo tiles `node e2e/store-tiles.mjs`) |
| Screenshots, 1280×800 | `screenshots/{en,nb}/`, numbered in upload order. All 5 go to both stores (Lars picked these, 2026-11-23): search, listing, book, compare, finances. 24-bit PNG, no alpha. Made by `STORE=1 SCALE=2 node e2e/tour.mjs <nb|en> light` (writes them straight here). STORE puts made-up homes on Finn's real pages (`e2e/fake-homes.mjs`: invented streets, headings, brokers and agents, no real listing data), uses our AI-generated photos from `listing-images/`, stamps the KI mark from `ai-mark/` on every photo shown (`e2e/ai-marks.mjs`), leaves Finn's ad slots blank in the picture (the extension itself never hides ads), and fails if any real address, name or heading shows up on a shot or in storage |
| Promo tiles | `promo/small-tile-*.png` (440×280), `promo/marquee-*.png` (1400×560), from `node e2e/store-tiles.mjs` |
| Privacy policy | `../PRIVACY.md`; public at https://larshellesy.lt/funn/privacy (pages built by `node site/build.mjs`) |
| Step-by-step publishing guide | `PUBLISHING.md` |

## Answers for the forms

**Category:** Chrome: Lifestyle › Household (or Productivity › Workflow & Planning). AMO: Shopping and Search Tools.

**Single purpose (Chrome):** Help people house hunting on finn.no keep track of and weigh up the homes they look at: private notes, tags, monthly cost estimates, viewings, a map and travel time for those listings, and a side-by-side comparison. Every feature serves that one purpose.

**Permission justifications (Chrome):**
- `storage`: saves the user's notes, tags, the listings they follow and their settings, locally.
- `alarms`: schedules a background re-check of saved listings every 12 hours to spot price changes and sold homes. Off until the user says yes (asked the first time they save a home).
- Host `https://www.finn.no/*`: shows the notebook panel and card controls on finn.no real estate pages, greys out homes the user ruled out wherever else finn.no shows them (front page, recommendations, favourites), re-reads the user's followed listings for changes, reads a listing page once when the user saves it from the search results or opens its photos in the overview, and reads a listing page when the user asks for a quick look from the search results (plus, while that quick look stays open, the home right before and after it in the list, at most two pages, one at a time), and reads a listing page when the user presses the photo arrow on that search card or clicks its photo to open the photo viewer (first press only; then the next one or two photos of that home are fetched from images.finncdn.no). When the user opens a home at the same address as one they saved long ago, it reads that earlier listing once (at most weekly per home) to check whether it is the same home listed again. No other sites.
- Remote code: none. All code ships in the package.
- No other permissions. The map loads image tiles from `cache.kartverket.no` and opt-in travel time calls `api.entur.io`; both are public, CORS-enabled services, so they need no host permission, only the CSP entries in `wxt.config.ts`.

**Data usage (Chrome):** Chrome's User Data FAQ (question 3) says data that is only stored or processed on the device must be disclosed too, so tick what Funn handles, not only what it sends: **Personally identifiable information** (the name of a co-buyer, if the user enters one), **Financial and payment information** (income, savings, debts, budget and loan offers the user types in), **Location** (positions of followed homes and the user's saved places; sent to Entur only if travel time is on), **Web history** (which finn.no listings the user opened, to mark them as seen; last 3,000) and **Website content** (facts read from finn.no listings). Leave the rest unticked (health, authentication, personal communications, user activity). Certify all three statements: not sold or transferred to third parties outside the approved use cases, not used for purposes unrelated to the single purpose, not used for creditworthiness or lending. Explanation where asked: "Everything is stored only in the user's browser (storage.local). Nothing is sent to the developer. Only if the user turns on travel time are the coordinates of their homes and saved places, and address searches they type, sent to Entur's public journey planner (api.entur.io)." Calendar links (Google/Outlook, off by default) are pages the user opens with their own click and never carry notes.

**AMO data collection:** declared in the manifest as `data_collection_permissions: { required: ['none'], optional: ['locationInfo'] }`. Firefox asks for `locationInfo` when the user turns on travel time in the overview, and it is released when they turn it off.

**Test notes for reviewers:** No account needed. `web-ext lint` reports two `innerHTML` warnings in the bundles: both are Preact's own code path for `dangerouslySetInnerHTML`, which Funn uses only to insert its own bundled logo (`assets/icon.svg?raw` in `CalendarAsk.tsx` and `TwinAsk.tsx`), never remote or user content. Open https://www.finn.no/realestate/homes/search.html, open any listing: the panel appears on the right. Click the toolbar icon to open the overview. Under Homes, the Map view shows followed homes on Kartverket's map; travel time (Entur) is off until you press "Turn on travel time" there.
