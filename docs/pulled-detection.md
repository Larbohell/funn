# Guessed features: what is off, what stays

Written 24 Nov 2026. Funn reads most of what it shows from Finn's own data
fields or works it out from the user's own numbers. A few features guess from
free text or from patterns instead. Those can be wrong in ways users can't
see, so the ones that put up a warning are switched off until we know their
false positives and negatives.

## Switched off

Both sit behind `LISTING_TEXT_WARNINGS` in `src/lib/flags.ts` (`false`). With
the flag off nothing is parsed, nothing is shown (panel, Compare, store text,
README) and summaries stored by earlier versions stay in storage but are never
read. The parsers and their unit tests are unchanged; `test/condition.test.ts`
mocks the flag on, `test/flags.test.ts` checks it ships off.

### 1. TG2/TG3 summary (tilstandsrapport)

- Code: `src/lib/finn/condition.ts` (`parseCondition`, version 6), shown by
  `ConditionSummary` in `src/content/Panel.tsx` and the "TG3, store avvik" row
  in `src/dashboard/Compare.tsx`.
- Input: the broker's free-text sections (`ad.propertyInfo[]`,
  `ad.generalText[]`, `ad.description`). Finn has no field for it.
- How it detects, per grade (TG2, TG3):
  - a stated count in fixed phrasings: "TG3 Store avvik - 0 punkter",
    "(TG2, totalt 39 stk.)", "totalt (0) stk. TG3", "TG1, antall 83",
    a summary table row, or "Ingen forhold har fått tildelt tilstandsgrad 3";
  - a stated share: "TG3: 5%";
  - a list under a heading for that grade ("Følgende bygningsdeler har fått
    TG3:") whose items carry a clear marker ("- ", "Avvik:"), counted up to the
    next heading. The agent's wording for each TG3 item is quoted.
  - Two readings that disagree cancel out. No confident match gives nothing.
- What we know: 47 unit tests on 36 real samples across estate agents
  (a corpus kept out of the repository, in the git-ignored `test/corpus/`). No measured recall: we don't know
  how many listings state a summary we miss, and no false-positive rate on a
  random sample.
- Failure that matters: a wrong low TG3 count reads as "this home is fine".

### 2. Shared-cost notes ("Felleskostnader fremover")

- Code: `costNotes` in `src/lib/finn/shared-costs.ts`, shown by
  `src/content/CostNotes.tsx` in the listing panel (buy only). Never stored.
- Input: the description (`ad.generalText[].textUnsafe` +
  `ad.propertyInfo[].content`) split into sentences.
- How it detects, sentence by sentence (Unicode-aware word boundaries):
  - `interestOnly`: avdragsfri fellesgjeld with an end year, end date or length;
  - `costRise`: an announced rise in felleskostnader (or the shared debt),
    with the percent when stated;
  - `plannedWork`: work the borettslag/sameie has decided on.
  - Left out: hedges ("kan bli justert", KPI boilerplate), questions, headings,
    past dates, owner house rules, sentences over 600 characters. Each note
    quotes the broker's sentence; at most four notes.
- What we know: 16 unit tests on real descriptions
  (kept out of the repository; maintainers put the corpus in the git-ignored `test/corpus/`). On 94 generic listings (20 Nov 2026)
  14 had notes and all 14 were genuine: precision looked good, recall unknown.
- Failure that matters: no note reads as "no rise coming".

### How to measure before turning them back on

1. Sample a few hundred random buy listings (not hand-picked), across agents
   and cities. Save the free text with the finnkode.
2. Label by hand from the prospectus or condition report: TG2/TG3 counts and
   any interest-only end, announced rise or decided work.
3. Run the parsers and count: right, wrong (false positive), missed (false
   negative), per agent. A wrong count is worse than a missing one.
4. Decide a bar (e.g. no wrong TG3 counts, recall stated in the UI copy) and
   re-check every few months, since agents change their templates.

## Relisted homes: now on hard IDs only (24 Nov 2026)

Lars chose to keep relisting detection but only on hard evidence
(`relistEvidence` in `src/lib/relisting.ts`):

- **Same home:** the same matrikkel unit from Finn's `ad.cadastres`
  (kommune-gnr/bnr plus seksjonsnummer, or andelsnummer in a borettslag);
  without a unit number, the same flat number in the address (H0301) or a
  detached house/cabin on the same gnr/bnr; or the same broker case number
  (oppdragsnummer, `externalAdId`) with the same broker and address.
- **Never the same:** different matrikkel units or plots, whatever the address says.
- **Otherwise nothing is shown.** The old address rules (`sameHome`) only pick
  earlier homes saved without IDs, whose IDs are then read from Finn once
  (at most weekly per home).
- Search cards carry no matrikkel, so they only show matches a listing page
  confirmed (`relistConfirmed` in storage).

Measured with `npm run measure:relist` (Oslo, 25 search pages, 1 250 cards,
69 same-address groups, 137 listing pages, 95 pairs of different homes in one
building):

| | Old address rules | Hard IDs |
| --- | --- | --- |
| Neighbouring flats called the same home | **4 of 95 (4 %)** | **0 of 95** |
| Pairs left undecided (nothing shown) | n/a | 7 |

- All 137 listings had a matrikkel; 127 (93 %) had a unit-specific number
  (70 seksjon, 74 andelsnummer). Those are recognised by the matrikkel alone.
  The other 7 % rely on the case number (134 of 137 have one) or the
  detached-house rule, so some of their relistings will go unnoticed. That is
  the trade we chose: a miss shows nothing, a false match shows someone
  else's flat next to your notes.
- No case number was shared by two different homes (0 clashes).
- Not measured: genuine relistings over time (none were in this one-day
  sample). The matrikkel is the official ID, so a relisting keeps it; re-run
  the script now and then, and keep the report under scripts/measure/out/.

## Other guesses, kept on for now (Lars to decide)

| Feature | How it guesses | Confidence | Suggestion |
| --- | --- | --- | --- |
| Municipal fees inside felleskost (`sharedCostCovers`) | Reads "Felleskostnader inkluderer" text for kommunale avgifter / eiendomsskatt so they aren't counted twice | Narrow text, few phrasings; a miss double-counts a few hundred kr a month | Keep, it only changes a number shown under "Slik er det regnet" |
| Shared debt split on search cards (`finnParts`) | Cards only give asking + total price; the difference is split with estimated purchase costs | Checked on 32 live listings, error up to ~11 000 kr; marked "estimate" | Keep |
| Purchase costs when missing (`estimateSalesCosts`) | 2.5 % duty + fees for freehold, 9 500 kr for co-op; unknown ownership counted as freehold | Rule-based, marked estimate | Keep |
| Viewing year on search cards (`parseViewingText`) | Card says "29. nov." without a year; placed on the next occurrence | Very reliable within a year | Keep |
| Sold, rented, gone (`statusFrom`) | Finn's own `disposed` flag; "utleid" in its label means rented; not playing means gone | Finn's fields, solid | Keep |
| Price drops and fee changes (background check) | Compares Finn's price and felleskost fields over time | Finn's fields, solid | Keep |
| Card facts from search results (`parse-card.ts`) | Reads labels on Finn's card markup | Breaks loudly if Finn changes markup, doesn't guess | Keep |
| Buy vs rent of a listing | From the Finn URL section | Deterministic | Keep |
