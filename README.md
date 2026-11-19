# Boligbok

A private notebook for house hunting on finn.no. Works for homes for sale and homes for rent.

- **Sidebar on every listing**: tags (Strong candidate, Maybe, or your own), a note that saves as you type, "Not for me" with an optional reason, key facts, the next viewing as a calendar file, and what the home costs per month.
- **Controls on search results**: tag, note or strike out a home right on its card. Struck-out homes fold into a thin line (or disappear, if you prefer) in later searches, with undo everywhere.
- **Monthly cost**: for buying, the annuity loan from your equity, rate, term and fees, plus shared costs, municipal fees and property tax, and other running costs, with the interest deduction and the 10 % equity rule. For renting, rent plus running costs, and the deposit and first month when you move in. Click any number to replace it with your own.
- **The book** (click the toolbar icon): every home you follow in a sortable, searchable table with inline editing, side-by-side comparison of 2 to 5 homes, and a loan offer comparison with effective rate and total cost of credit.

Everything is stored in `browser.storage.local`. Nothing is sent anywhere; the extension only reads finn.no pages, one at a time.

The product name lives in `src/brand.ts` (plus `public/_locales/*/messages.json` for store text).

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

`node e2e/shot.mjs` loads the built extension in Chromium against live finn.no, clicks through the main flows and writes screenshots to `e2e/out/`.

## How it reads Finn

Finn's real estate pages are React Router apps that embed their data as a turbo-stream payload (`streamController.enqueue(...)`). `src/lib/finn/stream.ts` decodes it, and `parse-listing.ts` maps the listing object to our facts. The visible `data-testid` label/value pairs are a fallback. Search cards are read from the DOM (`parse-card.ts`) because filters re-render them in place. Fixtures in `test/fixtures/` are real pages saved on 19 Nov 2026; refresh them when Finn changes its markup.

The content script waits for the page to finish loading before it touches the DOM, because inserting nodes during hydration makes React throw the page away and render it again.

## Layout

```
entrypoints/        WXT entrypoints: background, content script, dashboard page
src/brand.ts        product name and ids
src/lib/            data model, storage, cost and loan math, Finn parsers, i18n
src/content/        listing sidebar and search card controls (Preact in shadow roots)
src/dashboard/      the book: homes, compare, loan offers, settings
src/ui/             shared components and hooks
src/styles/         design tokens (ui.css), injected UI, dashboard
```

## Next: background tracking

The data model is ready for it. Each `TrackedListing` keeps the latest `facts`, a `changes` log of price, fee and status moves, and `checkedAt`. `fetchListingFacts` (in `src/lib/finn/fetch.ts`) already reads a listing page into facts without a DOM, and `recordFacts` merges and diffs them. The remaining work is an alarm in the background worker that re-checks the stalest listings about every 12 hours, a few at a time, and surfaces changes in the book.

## Browsers

Chrome and Firefox (MV3) build from the same code. Firefox treats site access as optional, so the book asks for it when it's missing. Safari can be added later with `xcrun safari-web-extension-converter` on the Chrome build.
