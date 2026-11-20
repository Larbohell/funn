/**
 * Fit marks on search cards: one quiet note in the margin when a home is
 * beyond what you can borrow for, or costs more each month than your budget.
 * Homes that fit get no mark at all.
 */
import type { MonthlyCost } from './cost';
import { affordability } from './lending';
import type { ListingFacts, Settings } from './types';

export type FitMark =
  /** Totalpris above what five times the income (minus other debt) plus equity reaches. */
  | { kind: 'limit'; over: number }
  /** The income would do, but there isn't 10 % plus purchase costs in equity. `over` is the equity missing. */
  | { kind: 'equity'; over: number }
  /** The monthly cost is above the monthly budget. */
  | { kind: 'budget'; over: number };

type FitSettings = Pick<Settings, 'equity' | 'grossIncomeYearly' | 'otherDebt' | 'budgetMonthly' | 'markOverLimit' | 'markOverBudget' | 'household' | 'loan'>;

/** The one mark a card shows, if any. The borrowing limit wins over the budget. */
export function fitMark(cost: MonthlyCost | undefined, facts: ListingFacts, s: FitSettings): FitMark | undefined {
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
