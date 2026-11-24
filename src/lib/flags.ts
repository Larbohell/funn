/**
 * Internal switches for features we keep in the code but don't ship.
 *
 * LISTING_TEXT_WARNINGS: things read from the broker's free text and shown as
 * warnings: the TG2/TG3 summary (finn/condition.ts) and the shared-cost notes
 * about interest-only debt ending, rising felleskostnader and decided work
 * (finn/shared-costs.ts costNotes). Off since 24 Nov 2026 until we know their
 * false positives and negatives; see docs/pulled-detection.md. With it off
 * nothing is parsed, nothing is shown, and summaries stored by earlier
 * versions are left in storage untouched but never read.
 *
 * Not a user setting. Flip it here (and in the e2e checks) to bring them back.
 */
export const LISTING_TEXT_WARNINGS = false;
