/**
 * Fit marks on search cards: one quiet note in the margin when a home is
 * beyond what the bank lends you plus your equity, or costs more each month than your budget.
 * Homes that fit get no mark at all.
 */
import type { MonthlyCost } from './cost';
import { DEFAULT_BORROW } from './defaults';
import type { ListingFacts, Settings, TrackedListing } from './types';

export type FitMark =
  /** Totalpris above what the bank lends you plus your equity. */
  | { kind: 'limit'; over: number }
  /** The loan would do, but there isn't 10 % plus purchase costs in equity. `over` is the equity missing. */
  | { kind: 'equity'; over: number }
  /** The monthly cost is above the monthly budget. */
  | { kind: 'budget'; over: number }
  /** A followed home now costs less than when you followed it. */
  | { kind: 'drop'; by: number }
  /** You opened this listing before. */
  | { kind: 'seen'; at: number };

export interface FitContext {
  /** The home in your book, if you follow it. */
  listing?: TrackedListing;
  /** When you last opened the listing, if you did. */
  openedAt?: number;
}

type FitSettings = Pick<Settings, 'equity' | 'budgetMonthly' | 'markOverLimit' | 'markOverBudget' | 'markPriceDrop' | 'markSeen' | 'household' | 'loan' | 'canBorrow'>;

/**
 * How much the price fell since you followed the home: the first recorded
 * price change starts from the price you followed it at.
 */
export function priceDrop(listing: TrackedListing | undefined, facts: ListingFacts): number {
  if (!listing) return 0;
  const field = listing.kind === 'rent' ? 'rentMonthly' : 'askingPrice';
  const now = facts[field];
  const first = listing.changes.find((c) => c.field === field && typeof c.from === 'number');
  const then = first ? (first.from as number) : listing.facts[field];
  return typeof now === 'number' && typeof then === 'number' && now > 0 && then > now ? then - now : 0;
}

/**
 * The one mark a card shows, if any, most important first: over the
 * borrowing limit, not enough equity, over budget, price dropped, seen.
 */
export function fitMark(cost: MonthlyCost | undefined, facts: ListingFacts, s: FitSettings, c: FitContext = {}): FitMark | undefined {
  return limitMark(cost, facts, s) ?? otherMark(c, facts, s);
}

function otherMark(c: FitContext, facts: ListingFacts, s: FitSettings): FitMark | undefined {
  const drop = s.markPriceDrop ? priceDrop(c.listing, facts) : 0;
  if (drop > 0) return { kind: 'drop', by: drop };
  if (s.markSeen && c.openedAt) return { kind: 'seen', at: c.openedAt };
  return undefined;
}

export function limitMark(cost: MonthlyCost | undefined, facts: ListingFacts, s: FitSettings): FitMark | undefined {
  if (!cost) return undefined;
  const hh = s.household ?? s;
  if (s.markOverLimit && cost.kind === 'buy' && cost.price > 0) {
    // Finn's totalpris (price, purchase costs and shared debt) against the loan plus equity.
    const reach = (s.canBorrow ?? DEFAULT_BORROW) + hh.equity;
    const total = cost.price + cost.salesCosts + (facts.sharedDebt ?? 0);
    if (total > reach) return { kind: 'limit', over: total - reach };
    if (cost.equityShortfall > 0) return { kind: 'equity', over: cost.equityShortfall };
  }
  if (s.markOverBudget && s.budgetMonthly > 0 && !cost.incomplete && cost.monthly > s.budgetMonthly) {
    return { kind: 'budget', over: cost.monthly - s.budgetMonthly };
  }
  return undefined;
}

/** The second line on a search card: what only you know about the home (a viewing clash, a price drop, that you saw it). */
export type FitNote =
  | { kind: 'drop'; by: number }
  | { kind: 'seen'; at: number }
  | { kind: 'clash'; with: TrackedListing };

/** Notes for the card's second line, a viewing clash first. */
export function fitNotes(facts: ListingFacts, s: FitSettings, c: FitContext & { clash?: TrackedListing } = {}): FitNote[] {
  const out: FitNote[] = [];
  if (c.clash) out.push({ kind: 'clash', with: c.clash });
  const drop = s.markPriceDrop ? priceDrop(c.listing, facts) : 0;
  if (drop > 0) out.push({ kind: 'drop', by: drop });
  if (s.markSeen && c.openedAt) out.push({ kind: 'seen', at: c.openedAt });
  return out;
}
