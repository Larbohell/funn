/**
 * Which loan the monthly costs use. Rate, term and termingebyr come only from
 * the loan offers the user has entered: the selected one, or the only one.
 * With no offer there is no loan cost, and the UI asks for one (a guess is
 * fine) instead of inventing a rate.
 */
import { DEFAULT_YEARS } from './defaults';
import type { LoanOffer, LoanTerms, OffersState, Settings } from './types';

export function activeOffer(state: OffersState | undefined): LoanOffer | undefined {
  if (!state?.offers.length) return undefined;
  return state.offers.find((o) => o.id === state.selected) ?? state.offers[0];
}

export function loanTerms(state: OffersState | undefined): LoanTerms | undefined {
  const o = activeOffer(state);
  return o && { offerId: o.id, bank: o.bank, ratePct: o.ratePct, years: o.years || DEFAULT_YEARS, feeMonthly: o.feeMonthly };
}

/** Settings plus the loan they imply, for the cost model. */
export function withLoan<S extends Settings>(settings: S, offers: OffersState | undefined): S {
  return { ...settings, loan: loanTerms(offers) };
}

export const newOfferId = () => Math.random().toString(36).slice(2, 10);

/** The defaults older versions shipped with; never typed in by a user. */
const LEGACY_DEFAULT = { ratePct: 5, years: 30, loanFeeMonthly: 50 };

/**
 * Older versions kept rate, term and fee as standalone settings. Turn those
 * into a selected offer so nobody loses what they typed: reuse an offer with
 * the same numbers, otherwise add one called "Mitt anslag". Untouched
 * defaults are dropped. Returns undefined when there is nothing to do.
 */
export function migrateLegacyLoan(
  rawSettings: Record<string, unknown> | undefined,
  offers: OffersState,
  estimateLabel: string,
): { settings: Record<string, unknown>; offers: OffersState } | undefined {
  if (!rawSettings || !('ratePct' in rawSettings || 'years' in rawSettings || 'loanFeeMonthly' in rawSettings)) return undefined;
  const { ratePct, years, loanFeeMonthly, ...rest } = rawSettings;
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
  const legacy = {
    ratePct: n(ratePct, 0.01, 100) ?? LEGACY_DEFAULT.ratePct,
    years: n(years, 1, 100) ?? LEGACY_DEFAULT.years,
    loanFeeMonthly: n(loanFeeMonthly, 0, 1e6) ?? LEGACY_DEFAULT.loanFeeMonthly,
  };
  const untouched =
    legacy.ratePct === LEGACY_DEFAULT.ratePct && legacy.years === LEGACY_DEFAULT.years && legacy.loanFeeMonthly === LEGACY_DEFAULT.loanFeeMonthly;
  const same = offers.offers.find((o) => o.ratePct === legacy.ratePct && o.years === legacy.years && o.feeMonthly === legacy.loanFeeMonthly);
  let next = offers;
  if (same) next = { ...offers, selected: same.id };
  else if (!untouched) {
    const offer: LoanOffer = {
      id: newOfferId(),
      bank: estimateLabel,
      ratePct: legacy.ratePct,
      years: legacy.years,
      feeMonthly: legacy.loanFeeMonthly,
      setupFee: 0,
    };
    next = { ...offers, offers: [...offers.offers, offer], selected: offer.id };
  }
  return { settings: rest, offers: next };
}
