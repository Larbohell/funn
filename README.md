# Funn

**A private notebook for house hunting on [finn.no](https://www.finn.no).** Notes, tags and the monthly cost on every listing and search result, a side-by-side comparison, a viewing plan and your loan offers, all kept in your own browser. For homes for sale and homes for rent.

> Funn is an independent, open-source project. It is not made by, affiliated with or endorsed by FINN.no AS. "FINN" is a trademark of FINN.no AS.

[Chrome Web Store](https://chromewebstore.google.com/detail/funn/klkcgecigafpnnmilhfgipnjjhfabhgl) · [Privacy](PRIVACY.md) · [Support](https://larshellesy.lt/funn) · [Contributing](CONTRIBUTING.md) · License: [GPL-3.0](LICENSE)

![The listing panel on a home for sale: what it costs a month, the next viewing, tags and a note](docs/screenshots/listing.jpg)

<table>
<tr>
<td width="50%"><img src="docs/screenshots/search.jpg" alt="Search results with Funn: monthly cost and controls on each card, a quick look panel and keyboard shortcuts"></td>
<td width="50%"><img src="docs/screenshots/compare.jpg" alt="The overview comparing three homes side by side"></td>
</tr>
<tr>
<td>Search results: cost, tags and notes on every card, quick look and keys</td>
<td>Compare homes side by side</td>
</tr>
</table>

<sub>The homes are made up and the photos are AI-generated, marked as such.</sub>

### Norsk

Funn er en nettleserutvidelse som gjør boligjakten på finn.no til din egen arbeidsflate, enten du skal kjøpe eller leie. Skriv notater og sett merkelapper rett i annonsen og i søkeresultatene, se hva boligen koster deg i måneden, sammenlign boliger side om side, legg visninger i kalenderen og sammenlign lånetilbud. Funn er et uavhengig prosjekt uten tilknytning til FINN.no AS.

**Personvern:** Alt du lagrer, blir liggende i nettleseren din. Funn har ingen server, ingen konto, ingen sporing og ingen annonser. Koden er åpen, så du kan sjekke det selv.

### English

Funn is a browser extension that turns house hunting on finn.no into your own workspace, for buying or renting. Write notes and add tags right on listings and search results, see what a home costs you each month, compare homes side by side, add viewings to your calendar and compare loan offers.

**Privacy:** everything you save stays in your browser. Funn has no server, no account, no tracking and no ads. The code is open, so you can check for yourself: what the extension reads and sends, and when, is under [What it touches](#what-it-touches) and in [PRIVACY.md](PRIVACY.md).

## Build and test

Needs Node 22 or newer.

```sh
npm ci
npm run build            # Chrome, Edge, Brave: .output/chrome-mv3
npm run build:firefox    # Firefox 128+: .output/firefox-mv3
npm test                 # unit tests: parsers, cost model, tracking, security
npm run compile          # type check
```

End-to-end tests drive the production build against live finn.no with real clicks; see [Develop](#develop).

## Features

- **Sidebar on every listing**: what the home costs per month first, with the full breakdown folded under "How it adds up" (click any number to replace it), the next viewing with "Add to calendar", tags (Strong candidate, Maybe, or your own), a note that saves as you type, "Rule out" with an optional reason, and key facts.
- **Photos and papers**: a gallery in the extension where photos can be pinned, hidden and searched by caption, floor plans on their own tab, and a link to the agent's prospectus and condition report.
- **Relisted homes**: a new finnkode for a home already in the book offers to carry over notes and history.
- **Quick look from search**: click the magnifier on a card (or press Space) and that home opens in a panel floating over Finn's filters, with monthly cost, viewing, tags and note. Its page is read only then; while the panel is open the home before and after are read too (one at a time, at most two), so stepping to the next or previous home is instant. Nothing moves on Finn's page.
- **Photos inside search cards**: hover a card's photo and previous/next arrows appear inside it (no layout change). The first press reads that one listing page for its photos (shared with the quick look's cache, `src/content/pages.ts`); after that the next one or two photos of that home are fetched ahead. The user's pinned photos come first and hidden ones are skipped. The photo changes only once the next one is decoded. A plain click on the photo (magnifier pointer) opens Funn's photo viewer at the photo shown (`src/content/CardViewer.tsx`); the text below still opens the listing, and Cmd/Ctrl/middle-click on the photo keep Finn's link. The setting "open photos in the photo viewer" turns this off. The quick look no longer has its own big photo. Left and right arrow keys step the card the keys are on. `src/content/CardPhotos.tsx`, checked by `e2e/card-photos.mjs` (Chrome) and `e2e/firefox-card-photos.mjs` (Firefox).
- **Browse with keys**: the Down and Up arrows (or J and K, chosen in Settings) move from card to card, ← and → step its photos, Space opens the quick look, Enter opens the listing, L saves, N writes a note, X rules out (Cmd+Z or Ctrl+Z undoes), 1 to 5 set tags, C adds to the comparison, Esc stops. A small key card shows them.
- **Compare from search**: tick up to five cards and a tray at the bottom shows them side by side (cost a month, kr per m², size, viewing) with the best value underlined; "Open in overview" saves them and opens Compare.
- **Finn's ads stay visible**: the quick look, key card and tray stay inside Finn's results layout and keep clear of Finn's ads (`src/content/ads.ts`): the quick look starts below the banner ad and ends above ads in the list, and the tray and key card step aside while an ad scrolls past behind them.
- **Controls on search results**: tag, note, rule out or add the viewing to a calendar right on each card. One quiet money mark per card when a home is over what you can buy for, or would leave you less each month than you want left over, with a small bar of your take-home pay. A second line says when a viewing clashes with one in your calendar, the price dropped since you followed it, or you opened it before. Homes you ruled out fold into a thin line in later searches, and are greyed and crossed through wherever else Finn shows them. Undo everywhere.
- **Monthly cost**: for buying, the annuity loan from your equity and the loan offer you chose, plus shared costs, municipal fees and property tax, with the interest deduction and the 10 % equity rule. For renting, the rent, and the deposit and first month when you move in. Buying or renting together splits the cost per person (by ownership share, income or equally when buying; by income or equally when renting).
- **Finances**: a skippable step-by-step walk-through, a plain-language note behind every term, take-home pay and what you want left over each month, what you can buy for (what the bank lends you plus your equity), and loan offers compared by effective rate and total cost of credit, with a link to Finansportalen.
- **Samboeravtale**: for a couple who bought together, a draft cohabitation agreement about the home (`src/dashboard/Agreement.tsx`, `src/lib/agreement/`). It reuses names, equity, shares, the cost split, the bank and the home's numbers, and only asks what is missing (birth dates, what they actually paid, land register or co-op share, family gifts and loans, buy-out terms), with the agreement filling in beside the questions. The home is picked from saved homes (searchable), a pasted Finn link (that one page is read on the click) or typed in. Own wording written from husstandsfellesskapsloven, arveloven and sameieloven, Norwegian and English. The PDF is written in the browser by a small writer using the PDF's built-in Times fonts (`pdf.ts`), so nothing leaves the computer. `e2e/agreement.mjs`.
- **The overview** (click the toolbar icon; called "the book" in the code): every home you follow in a sortable, searchable table with inline editing, side-by-side comparison of 2 to 5 homes including floor plans, a day-by-day viewing plan that flags clashes and exports one .ics, and a map of followed homes with opt-in travel time by public transport.

## What it touches

Everything is stored in `browser.storage.local`. The extension reads the finn.no page you are on, a listing page you ask for (quick look, card photos, photo viewer, saving from search), and, only if you say yes when it asks, the homes you follow in the background, one at a time. Photos are shown from Finn's image server (`images.finncdn.no`). The map in the overview loads Kartverket's tiles (`cache.kartverket.no`). Travel time is opt-in: only after the user turns it on are home and place coordinates (and typed address searches) sent to Entur (`api.entur.io`); see `src/lib/travel.ts` and PRIVACY.md. Permissions: `storage`, `alarms`, and access to `https://www.finn.no/*`.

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

The overview opens by itself after install. Pin the toolbar icon to get back to it.

## Building the store package (for Firefox Add-ons reviewers)

The Firefox package is bundled and minified by WXT (Vite/Rollup), all open source and run locally. To rebuild it from these sources:

- Tested on Ubuntu 24.04 (x86_64) and macOS, with **Node 22** (22.23.5) and npm 10.9. Use Node 22 rather than the reviewer default Node 24, so the output matches byte for byte.
- `npm ci` (installs the exact versions in `package-lock.json`)
- `npm run build:firefox`
- The result is `.output/firefox-mv3/`, identical to the uploaded package (checked with `diff -r` against the unzipped store package).

No other tools, downloads or private code are needed.

## Develop

```sh
npm install
npm run dev            # Chrome with hot reload
npm run dev:firefox
npm test               # parsers (against synthetic Finn pages), cost model, tracking
npm run compile        # type check
npm run build          # .output/chrome-mv3
npm run build:firefox  # .output/firefox-mv3
npm run zip && npm run zip:firefox   # store packages
```

Chromium end-to-end scripts run against the **production build** (`npm run build`, `.output/chrome-mv3`), the same closed shadow roots users get. Playwright locators can't see into closed roots, so `e2e/closed.mjs` finds our nodes through the DevTools protocol and acts with real mouse clicks and typing. `node e2e/overlay.mjs` checks the quick look, keys, fit line and comparison tray (and that no listing page is read until asked, and that none of it covers Finn's ads); `e2e/firefox-overlay.mjs` does the same in Firefox. A new install starts in the browser's language (bokmål if Norwegian, else English; `src/lib/browserLocale.ts`, checked by `e2e/install-language.mjs`), and headless Chromium reports English, so most Chromium scripts expect Norwegian and need `LANGUAGE=nb LANG=nb_NO.UTF-8` in the environment when run on their own (the npm e2e scripts set it). `npm run e2e` builds and runs `e2e/controls.mjs`, which clicks every control on search cards and the listing panel and checks that each one changes what is stored (exits non-zero on failure). `node e2e/shot.mjs` clicks through the main flows and writes screenshots to `e2e/out/`. `node e2e/review.mjs [nb|en] [light|dark]` captures every surface and state (panel, card bars, popovers, struck and tucked-away states, the book's views, empty states) at 2x for design review, in `e2e/out/review/`. `node e2e/tour.mjs [nb|en] [light|dark]` screenshots every surface and runs axe on each book view (`PLACEHOLDERS=1` swaps Finn's photos for neutral shapes, for store screenshots). `node e2e/panel-hide.mjs` checks that "Skjul panelet" works on the first click after the gallery and the rule-out form.

## How it reads Finn

Finn's real estate pages are React Router apps that embed their data as a turbo-stream payload (`streamController.enqueue(...)`). `src/lib/finn/stream.ts` decodes it, and `parse-listing.ts` maps the listing object to our facts. The visible `data-testid` label/value pairs are a fallback. Search cards are read from the DOM (`parse-card.ts`) because filters re-render them in place. The pages in `test/fixtures/` are synthetic: made-up homes in the shapes Finn used in Nov 2026, written by `node test/fixtures/make-fixtures.mjs`. When Finn changes its markup, change the shapes there. No pages, texts or photos from finn.no are kept in the repository. The e2e scripts pick live listings from Finn's search at run time (`e2e/live.mjs`; set `LISTING=<finnkode>` to pin one).

The content script waits for the page to finish loading before it touches the DOM, because inserting nodes during hydration makes React throw the page away and render it again.

## Layout

```
entrypoints/        WXT entrypoints: background, content script, dashboard page
src/brand.ts        product name and ids
src/lib/            data model, storage, cost and loan math, Finn parsers, i18n
src/content/        listing sidebar and search card controls (Preact in shadow roots)
src/dashboard/      the book: homes, compare, finances (financing, budget, loan offers), settings
src/ui/             shared components and hooks
src/styles/         design tokens (ui.css), injected UI, dashboard
```

## Background tracking

Background tracking is off until the user says yes; the extension asks the first time a home is saved. Then an hourly alarm in the background worker (`entrypoints/background.ts`, logic in `src/lib/recheck.ts`) re-reads the followed homes that haven't been checked for 12 hours, at most 6 per round, one at a time with a 2 to 5 second pause. Sold or gone homes are re-checked weekly; homes you ruled out are skipped. Pages are read with `fetchListingFacts`, which decodes Finn's embedded data without a DOM, so it works in the service worker. Price, fee and status moves go into each listing's `changes` log. The book shows them under "Nytt siden sist", the toolbar badge counts the unseen ones, and "Sjekk nå" runs a round on demand. The answer can be changed in settings.

Listing URLs keep the section they were seen in (`project`, `lettingsexternal` and so on, since the wrong section is a 404) and fall back to Finn's short form `https://www.finn.no/<finnkode>`, which redirects. Stored or imported URLs are never fetched or linked as-is; they're rebuilt from the id (`canonicalListingUrl`).

`npm run build && node e2e/tracking.mjs` checks this live: it seeds two homes with an outdated price, runs "Sjekk nå" and prints what changed.

## Relisted homes and shared costs ahead

**Switched off:** the shared-cost notes and the TG2/TG3 summary (`src/lib/finn/condition.ts`) are read from the broker's free text and are off behind `LISTING_TEXT_WARNINGS` in `src/lib/flags.ts` until their accuracy is measured. The code and unit tests stay; nothing is parsed or shown while the flag is off. What each one looks for: `docs/pulled-detection.md`.

`src/lib/relisting.ts` notices when a listing is an earlier home in the book listed again under a new finnkode, on hard evidence only: the same matrikkel unit (kommune, gnr, bnr, seksjonsnummer, read from Finn's `ad.cadastres`; without a seksjon also the same flat number H0301, or a detached house), or the same broker case number (oppdragsnummer) at the same address. Different matrikkel numbers are never a match, and the address alone never is. Homes saved before IDs were stored get their IDs read from Finn once (at most weekly) when the address rules point at them. The panel offers to move notes, tags and history over, keeps the earlier listing on record (`previous`) and adds the price change across the relisting to the history; search cards, which carry no matrikkel, only say "Du valgte bort denne i en tidligere annonse" for matches a listing page confirmed (`relistConfirmed`). "Ikke samme bolig" is remembered. `npm run measure:relist` compares the old address rules and the hard IDs on live listing pairs.

`src/lib/finn/shared-costs.ts` reads buy listings' descriptions for avdragsfri fellesgjeld (with its end date or length), announced rises in felleskostnader, and work the housing company has decided on. Each note quotes the broker's sentence; hedges ("kan bli justert"), questions, past dates and owner rules give no note. The patterns are tested on short example sentences (`test/shared-costs.test.ts`); maintainers who keep a corpus of real descriptions in the git-ignored `test/corpus/` get extra tests on it. The notes are read from the page on each visit and never stored.

`npm run build && node e2e/relist-costs.mjs` checks both live with real clicks.

## Browsers

Chrome and Firefox (MV3) build from the same code. Firefox treats site access as optional, so the overview asks for it when it's missing. Safari can be added later with `xcrun safari-web-extension-converter` on the Chrome build (needs a Mac, Xcode and an Apple developer account).

Firefox runs the same **store build** in a real Firefox: `e2e/firefox.mjs` (main flows: panel, tags, notes, card bars, ruling out, rentals, the background re-check) and `e2e/firefox-features.mjs` (Finances for two, fit marks, map tiles, travel time consent and Entur, panel ledger, photos). WebDriver reaches into closed shadow roots, and storage is read from the extension's own book page (needs `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`). Run them locally with Firefox and geckodriver on the PATH (`npx wxt build -b firefox && npm i --no-save selenium-webdriver@4`). The `Firefox` GitHub Actions workflow (`.github/workflows/firefox.yml`) runs the same plus type check, unit tests and `web-ext lint`, only when started by hand, to save Actions minutes.

## Publishing

Version: `package.json`. Listing texts, screenshots, promo tiles and answers for the store forms are in [`store/`](store/README.md); the privacy policy is [`PRIVACY.md`](PRIVACY.md).

```sh
npm run zip            # Chrome Web Store upload
npm run zip:firefox    # AMO upload, plus the sources zip AMO asks for
```

## License

Funn is free software under the [GNU General Public License v3.0](LICENSE). You may use, study, change and share it; if you share a changed version, it must stay under the GPL with its source available.

Funn reads finn.no pages in your own browser, for you. Please keep any fork that way: no servers that collect or republish Finn's listings, and don't present a fork as made by FINN.no.
