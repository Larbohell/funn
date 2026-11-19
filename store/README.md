# Store listing

Everything needed to publish Boligbok on the Chrome Web Store and Firefox Add-ons (AMO).

| What | Where |
| --- | --- |
| Packages | `npm run zip` → `.output/boligbok-<version>-chrome.zip`; `npm run zip:firefox` → `-firefox.zip` and `-sources.zip` (AMO asks for sources because the code is bundled) |
| Name, short description | `src/brand.ts`, `public/_locales/{en,nb}/messages.json` |
| Long description | `listing.en.md`, `listing.nb.md` |
| Icon | `public/icon/128.png` (from `assets/icon.svg`, `node e2e/icons.mjs`) |
| Screenshots, 1280×800 | `screenshots/{en,nb}/` (from `node e2e/review.mjs` with `W=1280 H=800 SCALE=1`) |
| Promo tiles | `promo/small-tile-*.png` (440×280), `promo/marquee-*.png` (1400×560), from `node e2e/store-tiles.mjs` |
| Privacy policy | `../PRIVACY.md`; the stores need it at a public URL |

## Answers for the forms

**Category:** Chrome: Productivity (or Tools). AMO: Shopping (or Other).

**Single purpose (Chrome):** Keep private notes, tags and monthly cost estimates for home listings on finn.no, and compare the homes you follow.

**Permission justifications (Chrome):**
- `storage`: saves the user's notes, tags, the listings they follow and their settings, locally.
- `alarms`: schedules a background re-check of followed listings every 12 hours to spot price changes and sold homes.
- Host `https://www.finn.no/*`: shows the notebook panel and card controls on finn.no real estate pages, and re-reads the user's followed listings for changes. No other sites.
- Remote code: none. All code ships in the package.

**Data usage (Chrome):** No user data is collected or transmitted. Tick none of the data types; certify that data is not sold, not used for unrelated purposes and not used for creditworthiness.

**AMO data collection:** declared in the manifest as `data_collection_permissions: { required: ['none'] }`.

**Test notes for reviewers:** No account needed. Open https://www.finn.no/realestate/homes/search.html, open any listing: the panel appears on the right. Click the toolbar icon to open the book.
