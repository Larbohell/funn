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
  (`test/fixtures/condition-samples.json`). No measured recall: we don't know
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
  (`test/fixtures/descriptions.json`). On 94 generic listings (20 Nov 2026)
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

## Other guesses, kept on for now (Lars to decide)

| Feature | How it guesses | Confidence | Suggestion |
| --- | --- | --- | --- |
| Relisted homes (`src/lib/relisting.ts`) | Same street address (normalized), same postal code or pins within 100 m, area within 3 %, no conflicting rooms/floor/unit, older finnkode not for sale | Precise rules, 12 unit tests, never measured on live relistings. Shows "Du har sett denne boligen før" and offers to move notes | Candidate to pull: it's a warning-like claim with unknown error rate. The move is undoable and "Ikke samme bolig" exists |
| Municipal fees inside felleskost (`sharedCostCovers`) | Reads "Felleskostnader inkluderer" text for kommunale avgifter / eiendomsskatt so they aren't counted twice | Narrow text, few phrasings; a miss double-counts a few hundred kr a month | Keep, it only changes a number shown under "Slik er det regnet" |
| Shared debt split on search cards (`finnParts`) | Cards only give asking + total price; the difference is split with estimated purchase costs | Checked on 32 live listings, error up to ~11 000 kr; marked "estimate" | Keep |
| Purchase costs when missing (`estimateSalesCosts`) | 2.5 % duty + fees for freehold, 9 500 kr for co-op; unknown ownership counted as freehold | Rule-based, marked estimate | Keep |
| Viewing year on search cards (`parseViewingText`) | Card says "29. nov." without a year; placed on the next occurrence | Very reliable within a year | Keep |
| Sold, rented, gone (`statusFrom`) | Finn's own `disposed` flag; "utleid" in its label means rented; not playing means gone | Finn's fields, solid | Keep |
| Price drops and fee changes (background check) | Compares Finn's price and felleskost fields over time | Finn's fields, solid | Keep |
| Card facts from search results (`parse-card.ts`) | Reads labels on Finn's card markup | Breaks loudly if Finn changes markup, doesn't guess | Keep |
| Buy vs rent of a listing | From the Finn URL section | Deterministic | Keep |
