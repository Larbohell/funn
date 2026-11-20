# Boligbok

A private notebook for house hunting on finn.no. Works for homes for sale and homes for rent.

- **Sidebar on every listing**: tags (Strong candidate, Maybe, or your own), a note that saves as you type, "Rule out" with an optional reason, key facts, the next viewing as a calendar file, and what the home costs per month.
- **Controls on search results**: tag a home, note it or rule it out right on its card. Homes you ruled out fold into a thin line (or disappear, if you prefer) in every later search (click the line to open the home anyway), and are greyed and crossed through wherever else Finn shows them: the front page, recommendations, a project's units. Undo everywhere.
- **Monthly cost**: for buying, the annuity loan from your equity, rate, term and fees, plus shared costs, municipal fees and property tax, and other running costs, with the interest deduction and the 10 % equity rule. For renting, rent plus running costs, and the deposit and first month when you move in. Click any number to replace it with your own.
- **The book** (click the toolbar icon): every home you follow in a sortable, searchable table with inline editing, side-by-side comparison of 2 to 5 homes, and a loan offer comparison with effective rate and total cost of credit.

Everything is stored in `browser.storage.local`. The extension reads finn.no pages for homes you follow, one at a time. The map in the book loads Kartverket's tiles (`cache.kartverket.no`). Travel time is opt-in: only after the user turns it on are home and place coordinates (and typed address searches) sent to Entur (`api.entur.io`); see `src/lib/travel.ts` and PRIVACY.md. Permissions: `storage`, `alarms`, and access to `https://www.finn.no/*`.

The product name lives in `src/brand.ts` (plus `public/_locales/*/messages.json` for store text).

## Install from source

Needs Node 22 or newer.

```sh
npm install
npm run build            # Chrome, Edge, Brave: .output/chrome-mv3
npm run build:firefox    # Firefox 128+: .output/firefox-mv3
```

- **Chrome**: open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick `.output/chrome-mv3`.
- **Firefox**: open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on" and pick `.output/firefox-mv3/manifest.json` (it stays until Firefox restarts; a permanent install needs the signed store version).

The book opens by itself after install. Pin the toolbar icon to get back to it.

## Develop

```sh
npm install
npm run dev            # Chrome with hot reload
npm run dev:firefox
npm test               # parsers (against saved Finn pages), cost model, tracking
npm run compile        # type check
npm run build          # .output/chrome-mv3
npm run build:firefox  # .output/firefox-mv3
npm run zip && npm run zip:firefox   # store packages
```

Chromium end-to-end scripts run against the **production build** (`npm run build`, `.output/chrome-mv3`), the same closed shadow roots users get. Playwright locators can't see into closed roots, so `e2e/closed.mjs` finds our nodes through the DevTools protocol and acts with real mouse clicks and typing. `npm run e2e` builds and runs `e2e/controls.mjs`, which clicks every control on search cards and the listing panel and checks that each one changes what is stored (exits non-zero on failure). `node e2e/shot.mjs` clicks through the main flows and writes screenshots to `e2e/out/`. `node e2e/review.mjs [nb|en] [light|dark]` captures every surface and state (panel, card bars, popovers, struck and tucked-away states, the book's views, empty states) at 2x for design review, in `e2e/out/review/`. Only the Firefox check (`e2e/firefox.mjs`) uses the `--mode e2e` build, for its storage bridge, since WebDriver can't drive extension pages there.

## How it reads Finn

Finn's real estate pages are React Router apps that embed their data as a turbo-stream payload (`streamController.enqueue(...)`). `src/lib/finn/stream.ts` decodes it, and `parse-listing.ts` maps the listing object to our facts. The visible `data-testid` label/value pairs are a fallback. Search cards are read from the DOM (`parse-card.ts`) because filters re-render them in place. Fixtures in `test/fixtures/` are real pages saved on 19 Nov 2026; refresh them when Finn changes its markup.

The content script waits for the page to finish loading before it touches the DOM, because inserting nodes during hydration makes React throw the page away and render it again.

## Layout

```
entrypoints/        WXT entrypoints: background, content script, dashboard page
src/brand.ts        product name and ids
src/lib/            data model, storage, cost and loan math, Finn parsers, i18n
src/content/        listing sidebar and search card controls (Preact in shadow roots)
src/dashboard/      the book: homes, compare, finances (financing, running costs, loan offers), settings
src/ui/             shared components and hooks
src/styles/         design tokens (ui.css), injected UI, dashboard
```

## Background tracking

An hourly alarm in the background worker (`entrypoints/background.ts`, logic in `src/lib/recheck.ts`) re-reads the followed homes that haven't been checked for 12 hours, at most 6 per round, one at a time with a 2 to 5 second pause. Sold or gone homes are re-checked weekly; homes you ruled out are skipped. Pages are read with `fetchListingFacts`, which decodes Finn's embedded data without a DOM, so it works in the service worker. Price, fee and status moves go into each listing's `changes` log. The book shows them under "Nytt siden sist", the toolbar badge counts the unseen ones, and "Sjekk nå" runs a round on demand. It can be turned off in settings.

Listing URLs keep the section they were seen in (`project`, `lettingsexternal` and so on, since the wrong section is a 404) and fall back to Finn's short form `https://www.finn.no/<finnkode>`, which redirects. Stored or imported URLs are never fetched or linked as-is; they're rebuilt from the id (`canonicalListingUrl`).

`npm run build && node e2e/tracking.mjs` checks this live: it seeds two homes with an outdated price, runs "Sjekk nå" and prints what changed.

## Relisted homes and shared costs ahead

`src/lib/relisting.ts` notices when a listing is an earlier home in the book listed again under a new finnkode (same address, postal code or nearby pin, area within 3 %, no conflicting rooms, floor or unit number, earlier finnkode lower and no longer for sale). The panel offers to move notes, tags and history over, keeps the earlier listing on record (`previous`) and adds the price change across the relisting to the history; search cards say "Du valgte bort denne i en tidligere annonse". "Ikke samme bolig" is remembered.

`src/lib/finn/shared-costs.ts` reads buy listings' descriptions for avdragsfri fellesgjeld (with its end date or length), announced rises in felleskostnader, and work the housing company has decided on. Each note quotes the broker's sentence; hedges ("kan bli justert"), questions, past dates and owner rules give no note. The patterns are tested on real descriptions (`test/shared-costs.test.ts`, `test/fixtures/descriptions.json`). The notes are read from the page on each visit and never stored.

`npm run build && node e2e/relist-costs.mjs` checks both live with real clicks.

## Browsers

Chrome and Firefox (MV3) build from the same code. Firefox treats site access as optional, so the book asks for it when it's missing. Safari can be added later with `xcrun safari-web-extension-converter` on the Chrome build (needs a Mac, Xcode and an Apple developer account).

The `Firefox` GitHub Actions workflow (`.github/workflows/firefox.yml`) runs only when started by hand (Actions tab, "Run workflow"), to save Actions minutes: type check, unit tests, the store package through Mozilla's `web-ext lint`, and `e2e/firefox.mjs`, which installs the e2e build in a real Firefox and runs the main flows against live finn.no (panel, tags, notes, card bars, striking out, rentals, the background re-check). Firefox's WebDriver can't drive extension pages, so in e2e builds only, the content script answers storage and re-check requests from the page (`e2eBridge` in `src/content/main.tsx`); store builds compile it out.

## Publishing

Version: `package.json` (`1.0.0`). Listing texts, screenshots, promo tiles and answers for the store forms are in [`store/`](store/README.md); the privacy policy is [`PRIVACY.md`](PRIVACY.md).

```sh
npm run zip            # Chrome Web Store upload
npm run zip:firefox    # AMO upload, plus the sources zip AMO asks for
```
