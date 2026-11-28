# Contributing to Funn

Thanks for helping. Bug reports, fixes and ideas are all welcome. Norwegian or English, whichever you prefer.

## When Finn changes its pages

This is the most common way Funn breaks, and the most useful fix. The parsers live in `src/lib/finn/` (`stream.ts` decodes the data Finn embeds in each page, `parse-listing.ts` and `parse-card.ts` read it). The unit tests run on synthetic pages written by `node test/fixtures/make-fixtures.mjs`: change the shapes there to match the new page, then fix the parser until `npm test` passes.

## Before you open a pull request

```sh
npm ci
npm run compile   # type check
npm test          # unit tests
npm run build     # then try the change in the browser
```

The end-to-end scripts in `e2e/` drive the production build against live finn.no with real clicks (see the README). Run the ones that cover your change if you can; they pick live listings by themselves (`e2e/live.mjs`).

## Ground rules

These keep Funn private and on the right side of Finn's terms. Changes that break them can't be merged.

- **Local only.** Everything the user saves stays in `browser.storage.local`. No servers, accounts, analytics or tracking. New network requests need a clear reason, must be listed in `PRIVACY.md`, and anything personal leaving the browser must be opt-in.
- **Read Finn gently.** Only the page the user is on, a page they ask for, or the homes they follow, one at a time with pauses. No crawling, no bulk downloads, no storing whole listings or photo galleries (store image addresses, never images).
- **No Finn data in the repository.** Don't commit saved Finn pages, listing texts, photos, broker names or real listing ids in tests. Make up the data, like `test/fixtures/make-fixtures.mjs` does.
- **Leave Finn's page alone.** Don't hide Finn's ads, shift its layout or make Funn look like part of FINN.no.
- **Plain words.** UI text is short, warm and clear, in both `nb` and `en` (`src/lib/i18n.ts`).

## License

Funn is licensed under the [GPL-3.0](LICENSE). By contributing, you agree that your contribution is licensed under the same terms.

Funn is not affiliated with FINN.no AS.
