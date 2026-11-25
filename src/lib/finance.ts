/**
 * Which loan the monthly costs use. Rate, term and termingebyr come only from
 * the loan offers the user has entered: the selected one, or the only one.
 * With no offer there is no loan cost, and the UI asks for one (a guess is
 * fine) instead of inventing a rate.
 */
import { DEFAULT_BORROW, DEFAULT_SETTINGS, DEFAULT_YEARS } from './defaults';
import { annuityPayment, effectiveRate, totalCostOfCredit } from './loan';
import type { Household, LoanOffer, LoanTerms, OffersState, Settings } from './types';

export function activeOffer(state: OffersState | undefined): LoanOffer | undefined {
  if (!state?.offers.length) return undefined;
  return state.offers.find((o) => o.id === state.selected) ?? state.offers[0];
}

export function loanTerms(state: OffersState | undefined): LoanTerms | undefined {
  const o = activeOffer(state);
  return o && { offerId: o.id, bank: o.bank, ratePct: o.ratePct, years: o.years || DEFAULT_YEARS, feeMonthly: o.feeMonthly };
}

/** Both buyers together, or just the one. */
export function household(s: Settings): Household {
  const me = { equity: s.equity, incomeMonthly: s.incomeMonthly, incomeYearly: s.incomeYearly ?? 0 };
  if (!s.together) return me;
  const p = s.partner;
  return {
    equity: me.equity + p.equity,
    incomeMonthly: me.incomeMonthly + p.incomeMonthly,
    incomeYearly: me.incomeYearly + (p.incomeYearly ?? 0),
  };
}

/**
 * Utlånsforskriften § 6: all debt at most five times gross yearly income.
 * Used to estimate what a bank lends until the user types the bank's amount.
 */
export const MAX_DEBT_TO_INCOME = 5;

/** Where "what the bank lends you" comes from: typed from the offer, estimated from income, or the example. */
export type BorrowSource = 'offer' | 'income' | 'example';

export function borrowSource(offers: OffersState | undefined, s?: Settings): BorrowSource {
  if (offers?.amount) return 'offer';
  return s && (household(s).incomeYearly ?? 0) > 0 ? 'income' : 'example';
}

/** What the bank lends you: the amount typed in Lånetilbud, else 5× gross income, else the example. */
export function canBorrow(offers: OffersState | undefined, s?: Settings): number {
  if (offers?.amount) return offers.amount;
  const yearly = s ? (household(s).incomeYearly ?? 0) : 0;
  return yearly > 0 ? yearly * MAX_DEBT_TO_INCOME : DEFAULT_BORROW;
}

/**
 * Has the user told us their equity? Buying together, an equity other than
 * the starting value, or a loan offer (entered after the equity question)
 * all say yes. Until then the equity is only an example, and nothing may
 * claim it falls short.
 */
export function equitySet(s: Settings, offers: OffersState | undefined): boolean {
  return s.together || !!s.equityGiven || s.equity !== DEFAULT_SETTINGS.equity || !!offers?.offers.length;
}

/** Nothing in Økonomi yet: the loan and the equity are both examples. */
export const financesUnknown = (s: Pick<Settings, 'canBorrowSet' | 'equitySet'>) => !s.canBorrowSet && !s.equitySet;

/** Settings plus what they imply (the loan in use, household totals, what you can borrow), for the cost model. */
export function withLoan<S extends Settings>(settings: S, offers: OffersState | undefined): S {
  return {
    ...settings,
    loan: loanTerms(offers),
    household: household(settings),
    canBorrow: canBorrow(offers, settings),
    canBorrowSet: borrowSource(offers, settings) !== 'example',
    canBorrowFrom: borrowSource(offers, settings),
    equitySet: equitySet(settings, offers),
  };
}

/**
 * First person's share of the monthly cost, 0–1, per the chosen split. A
 * rental has no owners, so rent splits by income or equally (`rentPayBy`).
 */
export function myShare(s: Settings, kind: 'buy' | 'rent' = 'buy'): number {
  const by = kind === 'rent' ? (s.rentPayBy ?? 'equal') : s.payBy;
  if (by === 'equal') return 0.5;
  if (by === 'income') {
    const a = s.incomeMonthly;
    const b = s.partner.incomeMonthly;
    return a + b > 0 ? a / (a + b) : 0.5;
  }
  return Math.min(100, Math.max(0, s.ownershipPct)) / 100;
}

export interface SplitPart {
  name: string;
  amount: number;
}

/**
 * How a monthly amount splits between the two buyers, or undefined when
 * buying alone. Both parts are rounded to `step` and always add up to the
 * total rounded the same way, so the parts match the total shown above them.
 */
export function splitMonthly(
  s: Settings,
  monthly: number,
  names: { me: string; partner: string },
  kind: 'buy' | 'rent' = 'buy',
  step = 1,
): [SplitPart, SplitPart] | undefined {
  if (!s.together) return undefined;
  const round = (n: number) => Math.round(n / step) * step;
  const mine = round(monthly * myShare(s, kind));
  return [
    { name: s.myName || names.me, amount: mine },
    { name: s.partner.name || names.partner, amount: round(monthly) - mine },
  ];
}

export interface OfferRow {
  o: LoanOffer;
  /** Interest, repayment and termingebyr each month. */
  monthly: number;
  eff: number;
  /** Interest and fees over the whole term. */
  total: number;
  /** The cheapest offer, when there are two or more. */
  best: boolean;
  /** How much more it costs over the loan than the best one, when both run over the same years; else 0. */
  more: number;
}

/**
 * The offers side by side for one loan amount, cheapest first. The lowest
 * effective rate is the cheapest loan: it counts every fee, and unlike the
 * cost over the loan it doesn't favour a shorter term (fewer years means
 * less interest in kroner, not a cheaper loan). Kroner are compared only
 * between offers over the same number of years.
 */
export function compareOffers(amount: number, offers: LoanOffer[]): OfferRow[] {
  const rows = offers
    .map((o) => ({
      o,
      monthly: annuityPayment(amount, o.ratePct, o.years) + o.feeMonthly,
      eff: effectiveRate(amount, o.ratePct, o.years, o.feeMonthly, o.setupFee),
      total: totalCostOfCredit(amount, o.ratePct, o.years, o.feeMonthly, o.setupFee),
      best: false,
      more: 0,
    }))
    .sort((a, b) => a.eff - b.eff || a.total - b.total);
  const best = rows.length > 1 ? rows[0] : undefined;
  if (!best) return rows;
  best.best = true;
  for (const r of rows) if (r !== best && r.o.years === best.o.years) r.more = Math.max(0, Math.round(r.total - best.total));
  return rows;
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
