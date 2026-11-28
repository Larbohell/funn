# Publishing Funn: Chrome Web Store and Firefox Add-ons

Step-by-step guide for the first release (1.2.0) and for later updates. Checked against the stores' own documentation on 20 November 2026. Nothing has been submitted yet.

Everything you upload is in the project files under `funn/store-1.2.0/` (the same files are in the repo under `store/`). The text answers for the forms are written out below, so you can copy them straight in.

---

## 0. Before you start (once)

| # | What | Status |
| --- | --- | --- |
| 1 | **Final icon** picked and wired in (`assets/icon.svg`, then `node e2e/icons.mjs` and `node e2e/store-tiles.mjs`, because the promo tiles contain the icon) | In progress in the icon thread |
| 2 | **Final packages** `funn-1.2.0-chrome.zip`, `funn-1.2.0-firefox.zip`, `funn-1.2.0-sources.zip`, rebuilt after the icon change | Comes from "Verify the 1.2.0 release" |
| 3 | **Privacy policy online** at `https://larshellesy.lt/funn/privacy`, plus the support page at `https://larshellesy.lt/funn`. Build them with `node site/build.mjs` (output in `site/out/`, pages under `funn/`). Host: Cloudflare Pages (free, no server). **Workers & Pages → Create → Pages → Upload assets**, upload the `site/out` folder, then **Custom domains → larshellesy.lt**. GitHub Pages from a public repo works too. Both stores reject a submission whose policy link doesn't load, so this has to be live **before** you press Submit | **Live** since 20 Nov 2026 (Cloudflare Worker `larshellesy`, static assets from `site/out`) |
| 4 | **Support email** shown on the support page and in both stores (suggestion: `funn@larshellesy.lt`, forwarded to your Gmail with Cloudflare **Email Routing**, which is free). Set it with `SUPPORT_EMAIL=... node site/build.mjs` | Your choice |
| 5 | **2-step verification** on the Google account. Chrome requires it to publish | Check |
| 6 | **Firefox add-on ID** is `boligbok@boligbok.app` (in `src/brand.ts`). Users never see it, but it can never change after the first upload. If you'd rather it said `funn@larshellesy.lt`, change it now and rebuild | Optional |

---

## 1. Chrome Web Store

Dashboard: https://chrome.google.com/webstore/devconsole (you're already registered; "0/2 utvidelsesgrense" means new accounts can publish two items).

### 1.1 Account (Konto, once)

1. **Profil / Account**: set the **publisher display name** (shown as "Tilbys av" on the listing). Your own name or "Funn" both work. Add and **verify the contact email** (Google mails a link). Turn on the email notifications for "published" and "staged" items.
2. **Trader / non-trader declaration** (EU Digital Services Act). Choose **Non-trader**: Funn is free, has no ads, purchases or business behind it, and you're not acting in your trade or profession. Effect: EU users see a note that EU consumer-protection rights don't apply to deals with you, and **no address or phone number is published**. If you ever charge money or run it as a business, switch to **Trader**. That requires a legal name, address and an SMS phone number, which are verified and **shown publicly** on the listing, plus a payments profile.

### 1.2 Upload

**Varer → + Ny vare → choose `funn-1.2.0-chrome.zip`**. The dashboard reads the name ("Funn"), the short description (from `_locales/en` and `_locales/nb`) and the icon from the package. You can't edit those in the dashboard.

### 1.3 Store listing tab (Butikkoppføring)

Use the language menu at the top. The default is **English** (because `default_locale` is `en`). Then switch to **Norsk (bokmål)** and fill in the localised fields again.

| Field | English | Norsk |
| --- | --- | --- |
| Description | `store/listing.en.md`: everything under **Description**, plus the **New in 1.2.0** paragraph. Paste as plain text: drop the `**` marks, keep the CAPITAL section lines | `store/listing.nb.md`, same parts |
| Category | **Lifestyle › Household** if the menu has it, otherwise **Productivity › Workflow & Planning** (same for both languages) | |
| Language | English | Norsk (bokmål) |
| Store icon 128×128 | `public/icon/128.png` (from the final icon) | (global) |
| Screenshots 1280×800, max 5 | `screenshots/en/1-search … 5-finances.png`, in that order | `screenshots/nb/1 … 5` (localised screenshots) |
| Small promo tile 440×280 | `promo/small-tile-nb.png`. Chrome **can't localise tiles**, so pick one. I'd use the Norwegian one, because the audience is Norwegian | (global) |
| Marquee 1400×560 | `promo/marquee-nb.png` (optional, only used if Google features it) | (global) |
| YouTube video | Leave empty | |
| Official URL | Optional. If you verify larshellesy.lt in Google Search Console (**Add a new site** in this menu), the listing shows it under the title as a verified publisher. It's fine to skip | |
| Homepage URL | `https://larshellesy.lt/funn` | |
| Support URL | `https://larshellesy.lt/funn` | |
| Mature content | Off | |

Promo tiles are reviewed separately and only approved after the item is published, so they may show up a few days after the listing does.

### 1.4 Privacy tab (Personvern)

**Single purpose**

> Help people house hunting on finn.no keep track of and weigh up the homes they look at: private notes, tags, monthly cost estimates, viewings, a map and travel time for those listings, and a side-by-side comparison. Every feature serves that one purpose.

**Permission justifications**

- **storage**:
  > Saves the user's notes, tags, the listings they follow and their settings, locally in the browser. Nothing is sent to a server.
- **alarms**:
  > Schedules the background re-check of saved listings (every 12 hours, a few at a time) to spot price changes and sold homes. It is off until the user says yes the first time they save a home.
- **Host permission `https://www.finn.no/*`**:
  > Shows the notebook panel and card controls on finn.no real estate pages, and greys out homes the user ruled out wherever else finn.no shows them. Reads a listing page only when the user asks for it: saving from search results, a quick look (plus at most the previous and next home while it stays open, one at a time), the photo arrows or photo viewer on a search card, or opening a saved home's photos. When the user opens a home at the same address as one saved long ago, it reads that earlier listing once (at most weekly) to check whether it is the same home listed again. If the user has opted in, it re-reads saved listings in the background to notice price changes. No other sites. The map tiles (cache.kartverket.no) and opt-in travel time (api.entur.io) are public CORS services and need no host permission.

**Remote code**: **No, I am not using remote code.** All code is in the package, and the CSP allows scripts from `'self'` only.

**Data usage**: tick these five boxes. Chrome's User Data FAQ (question 3) says data that is only stored on the device must be declared too:

| Box | Tick? | Why |
| --- | --- | --- |
| Personally identifiable information | **Yes** | The name of a co-buyer, if the user types one into Finances |
| Health information | No | |
| Financial and payment information | **Yes** | Income, savings, debts, budget and loan offers the user types in |
| Authentication information | No | |
| Personal communications | No | |
| Location | **Yes** | Positions of followed homes and the user's saved places. Sent to Entur only if travel time is turned on |
| Web history | **Yes** | Which finn.no listings the user has opened (to mark them as seen, last 3,000) |
| User activity | No | Keys and clicks are handled, never logged |
| Website content | **Yes** | Facts read from finn.no listings (price, costs, area, viewings) |

Then tick all three certifications: not sold or transferred to third parties (outside the approved uses), not used for unrelated purposes, not used for creditworthiness or lending.

The listing will say Funn "handles" these data types. That's accurate, and the privacy policy and the description both say right away that everything stays in the browser. Declaring less than the policy describes is a common rejection reason ("Purple Lithium" and the related user-data codes).

**Privacy policy URL**: `https://larshellesy.lt/funn/privacy`

### 1.5 Distribution tab (Distribusjon)

- **Payments**: Free.
- **Visibility**: **Public**. If you want a soft launch where only people with the link can install, choose **Unlisted**. It goes through the same review.
- **Regions**: All regions is simplest. Norway only is fine too, since Funn only works on finn.no.

### 1.6 Test instructions tab

No login needed. Paste this:

> No account needed. Open https://www.finn.no/realestate/homes/search.html, then open any listing: Funn's notebook panel appears on the right. Search result cards get small controls (save, tag, note, rule out). Click the Funn toolbar icon to open the overview (all saved homes, comparison, finances, map). Travel time on the map is off until you press "Turn on travel time".

### 1.7 Submit

Press **Send til gjennomgang** (Submit for review). The confirmation dialog has a box for **publishing automatically after review**. Untick it if you want to press Publish yourself, for example to go live in both stores the same day. An approved item then waits up to **30 days** for you.

**Review time**: usually a few days for a new item, sometimes up to a few weeks. Funn asks for only one host (finn.no) and two harmless permissions, which helps. If nothing has happened after three weeks, contact developer support.

---

## 2. Firefox Add-ons (AMO)

Developer hub: https://addons.mozilla.org/developers/. Free, no fee and no trader declaration.

### 2.1 Account

Log in or register with a Mozilla account, and accept the developer agreement. AMO asks for **two-factor authentication** before the first upload. Set it up when it asks.

### 2.2 Upload

1. **Submit a New Add-on → "On this site"** (listed on AMO).
2. Upload `funn-1.2.0-firefox.zip`. Expect **two warnings** about `innerHTML`. They come from Preact's `dangerouslySetInnerHTML` code path, used only for Funn's own bundled logo, and are explained in the reviewer notes. No errors.
3. Platforms: **Firefox** (desktop). Leave Android unticked: Funn hasn't been tested on Firefox for Android, and finn.no's mobile layout is different.
4. "Do you need to submit source code?" **Yes**. Upload `funn-1.2.0-sources.zip`. The code is bundled and minified, so Mozilla requires the sources. The zip has a README section, "Building the store package", for the reviewer. I rebuilt it from that zip with `npm ci && npm run build:firefox` on Node 22 and the result was **byte-for-byte identical** to the Firefox package. Mozilla's reviewers use Node 24 by default, so the README tells them to use Node 22.

### 2.3 Describe the add-on

| Field | Value |
| --- | --- |
| Name | Funn |
| Add-on URL | `funn` if it's free, otherwise `funn-boligjakt` |
| Summary (max 250) | The short description from `listing.en.md` |
| Description | Same text as on Chrome (`listing.en.md`). AMO supports some Markdown, but plain text is fine |
| Experimental / requires payment | Both unticked |
| Categories (max 2) | **Shopping** and **Search Tools** |
| Support email | Your support address (e.g. `funn@larshellesy.lt`) |
| Support website | `https://larshellesy.lt/funn` |
| License | **All Rights Reserved** (the code is private). If you ever open-source it, MIT is the usual choice |
| Privacy policy | Tick "This add-on has a privacy policy" and **paste the English half of `PRIVACY.md`**. AMO hosts the text itself, so no URL is needed |
| Notes for reviewers | Paste `store/amo-reviewer-notes.txt` |

**Data collection** is declared in the manifest (`data_collection_permissions`: required `none`, optional `locationInfo`), so there's no form for it. Firefox shows it on install, and asks for the location consent when the user turns on travel time.

### 2.4 After submitting

Listed add-ons are usually **signed and public within minutes to a few hours** after the automatic checks. A human reviewer may still look later, and you'll get an email if they want changes. Then add the rest in **Edit Product Page**:

- **Screenshots**: all five from `screenshots/en/` (1-search … 5-finances). AMO accepts any size, and 1280×800 is ideal. Add a caption to each if you like.
- **Norwegian listing**: switch the locale menu to **Norsk bokmål** and paste name, summary and description from `listing.nb.md`, and the Norwegian half of `PRIVACY.md` as its privacy policy. (AMO screenshots aren't per language. Use the English ones, or the Norwegian ones if Norway is the main audience.)
- **Version notes** for 1.2.0: `store/release-notes.json`.

---

## 3. Rejection risks that apply to Funn

| Risk | Why it applies | What's already done / what to do |
| --- | --- | --- |
| **Trademark / impersonation** (Chrome "Red Nickel/Potassium/Silicon", AMO's trademark policy) | "Funn" sits close to "FINN", and the screenshots show finn.no pages | Its own name and icon, no Finn logo, "independent extension, not made by or affiliated with FINN.no" in the description, policy and support page, Finn's photos swapped for placeholders. The store reviews themselves rarely object, but **FINN.no can file an IP complaint later**, and the stores act on those. If the name ever worries you, change it before launch, not after |
| **Privacy policy missing or mismatched** ("Purple Lithium") | The link has to load at review time and match the data boxes | Pages ready. Get them live before submitting, and tick the boxes in 1.4 |
| **Functionality not working** ("Yellow Magnesium") | US reviewers, a Norwegian site | finn.no works from abroad, and the test instructions give exact URLs |
| **Excessive permissions** ("Purple Potassium") | | Only `storage`, `alarms` and one host |
| **Remote code** ("Blue Argon") | | None. The CSP forbids it |
| **AMO: build can't be reproduced** | Bundled code | Verified identical, with build steps in the README |
| **Keyword spam** ("Yellow Argon") | | The descriptions are plain prose. Don't add lists of place names or "finn finn.no bolig" keywords |

If Chrome rejects it, the email names a colour-and-element code. Look it up at https://developer.chrome.com/docs/webstore/troubleshooting, fix it, and resubmit, or use **Appeal** on the item page if you think it's wrong.

---

## 4. Later updates, automated

**Short answer to "is there an MCP for this?"**: neither Google nor Mozilla offers one. Both have APIs for **uploading and publishing new versions**, though, and the repo now has a script and a manual GitHub Action for that. Once the secrets below exist, an update is: bump the version, add release notes, press Run.

**What must stay manual**

- Chrome: **creating the item** (the API can't), and **any change to the listing**: description, screenshots, privacy answers, a new permission's justification. Those are dashboard-only.
- Firefox: the first listing is easiest by hand (screenshots and the privacy policy text aren't covered by `web-ext`). After that, uploads, source code, release notes and reviewer notes all go through the API. Listing text is edited on the website.

### 4.1 One-time setup: Chrome (service account, never expires)

1. https://console.cloud.google.com → create a project (e.g. "funn-publish").
2. Search **Chrome Web Store API** → **Enable**.
3. **IAM & Admin → Service accounts → Create service account** (any name, **no roles**). Open it → **Keys → Add key → JSON**. A file downloads.
4. Chrome dashboard → **Konto / Account** → **Service account** → paste the service account's email (`…@….iam.gserviceaccount.com`).
5. Note your **publisher ID** (Publisher → Settings) and Funn's **item ID** (the 32-letter ID on the Package tab after the first upload).

(Alternative: an OAuth client plus a refresh token from the OAuth Playground. If the consent screen stays in "Testing", the token **stops working after 7 days**, so the service account is the better choice.)

### 4.2 One-time setup: Firefox

https://addons.mozilla.org/developers/addon/api/key/ → **Generate new credentials**. "JWT issuer" is the key and "JWT secret" is the secret.

### 4.3 Secrets (you add them, I never see them)

In GitHub: **funn → Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `CWS_PUBLISHER_ID` | Publisher ID |
| `CWS_EXTENSION_ID` | Item ID |
| `CWS_SERVICE_ACCOUNT_JSON` | The whole JSON key file, pasted |
| `WEB_EXT_API_KEY` | AMO JWT issuer |
| `WEB_EXT_API_SECRET` | AMO JWT secret |

### 4.4 Each update

1. Bump `version` in `package.json`, and add that version's notes (en-US, nb-NO) to `store/release-notes.json`.
2. Commit and push to main.
3. GitHub → **Actions → Publish update → Run workflow**, then pick both, chrome or firefox. Tick "staged" if Chrome should wait for you to press Publish after review. It runs only when you press the button, roughly 3 to 5 minutes of Actions time.

The same thing works locally: `npm run zip && npm run zip:firefox`, then `npm run publish:stores -- both` with the same names set as environment variables. `--dry-run` shows what would happen without sending anything. The script is `scripts/publish.mjs` (Chrome Web Store API v2: upload, then publish; Firefox: `web-ext sign --channel listed` with the sources zip and notes). It hasn't been run against the real stores yet, because the items don't exist. The first real update will be its test.

Each update still goes through each store's normal review.

---

## Sources

- Chrome: [Publish](https://developer.chrome.com/docs/webstore/publish), [Store listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [Privacy tab](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), [Distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution), [Images](https://developer.chrome.com/docs/webstore/images), [Review process](https://developer.chrome.com/docs/webstore/review-process), [Rejection codes](https://developer.chrome.com/docs/webstore/troubleshooting), [Trader disclosure](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure), [API](https://developer.chrome.com/docs/webstore/using-api), [Service accounts](https://developer.chrome.com/docs/webstore/service-accounts)
- Firefox: [Submitting an add-on](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/), [Source code submission](https://extensionworkshop.com/documentation/publish/source-code-submission/), [web-ext sign](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/)
