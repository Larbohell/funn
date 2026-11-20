/**
 * Fit marks on search cards: one quiet note in the margin when a home is
 * beyond what you can borrow for, or costs more each month than your budget.
 * Homes that fit get no mark at all.
 */
import type { MonthlyCost } from './cost';
import { affordability } from './lending';
import type { ListingFacts, Settings, TrackedListing } from './types';

export type FitMark =
  /** Totalpris above what five times the income (minus other debt) plus equity reaches. */
  | { kind: 'limit'; over: number }
  /** The income would do, but there isn't 10 % plus purchase costs in equity. `over` is the equity missing. */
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

type FitSettings = Pick<Settings, 'wantBedrooms' | 'wantArea' | 'equity' | 'grossIncomeYearly' | 'otherDebt' | 'budgetMonthly' | 'markOverLimit' | 'markOverBudget' | 'markPriceDrop' | 'markSeen' | 'household' | 'loan'>;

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
    const a = affordability({ equity: hh.equity, grossIncomeYearly: hh.grossIncomeYearly, otherDebt: hh.otherDebt });
    if (a) {
      const total = cost.price + cost.salesCosts + (facts.sharedDebt ?? 0);
      if (total > a.byIncome) return { kind: 'limit', over: total - a.byIncome };
      if (cost.equityShortfall > 0) return { kind: 'equity', over: cost.equityShortfall };
    }
  }
  if (s.markOverBudget && s.budgetMonthly > 0 && !cost.incomplete && cost.monthly > s.budgetMonthly) {
    return { kind: 'budget', over: cost.monthly - s.budgetMonthly };
  }
  return undefined;
}

/** The second line on a search card: how the home fits what you want, and what only you know about it. */
export type FitNote =
  | { kind: 'bedrooms'; ok: boolean; have: number; want: number }
  | { kind: 'area'; ok: boolean; have: number; want: number }
  | { kind: 'drop'; by: number }
  | { kind: 'seen'; at: number }
  | { kind: 'clash'; with: TrackedListing };

/**
 * Notes for the card's second line, misses first. Must-haves only show when
 * the user set them and the card says enough to judge.
 */
export function fitNotes(facts: ListingFacts, s: FitSettings, c: FitContext & { clash?: TrackedListing } = {}): FitNote[] {
  const out: FitNote[] = [];
  if (s.wantBedrooms > 0 && typeof facts.bedrooms === 'number') out.push({ kind: 'bedrooms', ok: facts.bedrooms >= s.wantBedrooms, have: facts.bedrooms, want: s.wantBedrooms });
  if (s.wantArea > 0 && typeof facts.area === 'number') out.push({ kind: 'area', ok: facts.area >= s.wantArea, have: facts.area, want: s.wantArea });
  if (c.clash) out.push({ kind: 'clash', with: c.clash });
  const drop = s.markPriceDrop ? priceDrop(c.listing, facts) : 0;
  if (drop > 0) out.push({ kind: 'drop', by: drop });
  if (s.markSeen && c.openedAt) out.push({ kind: 'seen', at: c.openedAt });
  const miss = (n: FitNote) => (n.kind === 'clash' || ((n.kind === 'bedrooms' || n.kind === 'area') && !n.ok) ? 0 : 1);
  return out.sort((a, b) => miss(a) - miss(b));
}
