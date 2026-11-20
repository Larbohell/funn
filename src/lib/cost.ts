import { annuityPayment, firstMonthSplit } from './loan';
import type { CostOverrides, ListingFacts, LoanTerms, Settings } from './types';

/** Norwegian lending rules (utlånsforskriften, from 2025): at least 10 % equity. */
export const MIN_EQUITY_SHARE = 0.1;
/** Interest on mortgage debt is deductible at the ordinary income tax rate. */
export const INTEREST_DEDUCTION_RATE = 0.22;

export type CostSource = 'finn' | 'you' | 'estimate' | 'default' | 'missing';

export interface CostLine<K extends string = string> {
  key: K;
  amount: number;
  source: CostSource;
}

export interface BuyCost {
  kind: 'buy';
  price: number;
  priceSource: CostSource;
  salesCosts: number;
  salesCostsSource: CostSource;
  loan: number;
  equity: number;
  /** Equity needed under the 10 % rule, including purchase costs. */
  equityNeeded: number;
  equityShortfall: number;
  loanPayment: number;
  interest: number;
  principalPaid: number;
  loanFee: number;
  shared: CostLine<'shared'>;
  /** Kommunale avgifter and eiendomsskatt, per month. */
  municipal: CostLine<'municipal'>;
  extras: CostLine<'extras'>;
  /** Monthly total before tax effects. */
  monthly: number;
  /** Monthly total after the 22 % interest deduction (first month). */
  monthlyAfterTax: number;
  incomeShare?: number;
  /** True when we lack a price or a loan offer, so the numbers mean nothing. */
  incomplete: boolean;
  /** What is missing: the home's price, or a loan offer to take rate and fee from. */
  missing?: 'price' | 'offer';
  /** The offer whose terms are used. */
  loanTerms?: LoanTerms;
}

export interface RentCost {
  kind: 'rent';
  rent: number;
  rentSource: CostSource;
  deposit: number;
  depositSource: CostSource;
  extras: CostLine<'extras'>;
  monthly: number;
  /** Paid before moving in: deposit plus the first month. */
  upfront: number;
  depositMonths?: number;
  incomeShare?: number;
  incomplete: boolean;
}

export type MonthlyCost = BuyCost | RentCost;

type CostSettings = Pick<
  Settings,
  'equity' | 'loan' | 'household' | 'buyExtrasMonthly' | 'rentExtrasMonthly' | 'incomeMonthly'
>;

/** Household totals when buying together, else the single buyer's own. */
const equityOf = (s: CostSettings) => s.household?.equity ?? s.equity;
const incomeOf = (s: CostSettings) => s.household?.incomeMonthly ?? s.incomeMonthly;

function pick(
  override: number | undefined,
  finn: number | undefined,
  fallback?: { amount: number; source: CostSource },
): { amount: number; source: CostSource } {
  if (override != null && Number.isFinite(override)) return { amount: override, source: 'you' };
  if (finn != null && Number.isFinite(finn)) return { amount: finn, source: 'finn' };
  return fallback ?? { amount: 0, source: 'missing' };
}

/**
 * Rough purchase costs when Finn doesn't list them: 2.5 % document duty for
 * freehold (selveier) plus registration fees; housing cooperative shares
 * (andel/aksje) have no duty, only a small fee.
 */
export function estimateSalesCosts(price: number, ownershipType?: string): number {
  if (!price) return 0;
  const t = (ownershipType ?? '').toLowerCase();
  const isFreehold = /selveier|eier/.test(t) && !/andel|aksje|obligasjon/.test(t);
  if (isFreehold) return Math.round(price * 0.025 + 1300);
  return 5000;
}

export function buyCost(facts: ListingFacts, o: CostOverrides, s: CostSettings): BuyCost {
  const finnPrice =
    facts.askingPrice ??
    // Totalpris = prisantydning + omkostninger + fellesgjeld
    (facts.totalPrice != null && facts.salesCosts != null
      ? facts.totalPrice - facts.salesCosts - (facts.sharedDebt ?? 0)
      : undefined);
  const price = pick(o.price, finnPrice);
  const salesCosts = pick(o.salesCosts, facts.salesCosts, {
    amount: estimateSalesCosts(price.amount, facts.ownershipType),
    source: price.amount ? 'estimate' : 'missing',
  });
  const shared = pick(o.sharedCostMonthly, facts.sharedCostMonthly, { amount: 0, source: 'missing' });
  const yearly =
    facts.municipalFeesYearly != null || facts.estateTaxYearly != null
      ? ((facts.municipalFeesYearly ?? 0) + (facts.estateTaxYearly ?? 0)) / 12
      : undefined;
  const municipal = pick(o.municipalMonthly, yearly, { amount: 0, source: 'missing' });
  const extras = pick(o.extrasMonthly, undefined, { amount: s.buyExtrasMonthly, source: 'default' });

  const equity = equityOf(s);
  const loan = Math.max(0, price.amount + salesCosts.amount - equity);
  // Without an offer there is no rate to use: leave the loan out and say so.
  const terms = s.loan;
  const split = terms ? firstMonthSplit(loan, terms.ratePct, terms.years) : { payment: 0, interest: 0, principal: 0 };
  const loanFee = loan > 0 && terms ? terms.feeMonthly : 0;
  const missing = price.amount <= 0 ? 'price' : loan > 0 && !terms ? 'offer' : undefined;
  const monthly = split.payment + loanFee + shared.amount + municipal.amount + extras.amount;
  const monthlyAfterTax = monthly - split.interest * INTEREST_DEDUCTION_RATE;

  // Banks count the share of joint debt (fellesgjeld) as part of the price.
  const equityNeeded = Math.ceil((price.amount + (facts.sharedDebt ?? 0)) * MIN_EQUITY_SHARE + salesCosts.amount);

  return {
    kind: 'buy',
    price: price.amount,
    priceSource: price.source,
    salesCosts: salesCosts.amount,
    salesCostsSource: salesCosts.source,
    loan,
    equity,
    equityNeeded,
    equityShortfall: Math.max(0, equityNeeded - equity),
    loanPayment: split.payment,
    interest: split.interest,
    principalPaid: split.principal,
    loanFee,
    shared: { key: 'shared', ...shared },
    municipal: { key: 'municipal', ...municipal },
    extras: { key: 'extras', ...extras },
    monthly,
    monthlyAfterTax,
    incomeShare: incomeOf(s) > 0 ? monthly / incomeOf(s) : undefined,
    incomplete: !!missing,
    missing,
    loanTerms: terms,
  };
}

export function rentCost(facts: ListingFacts, o: CostOverrides, s: CostSettings): RentCost {
  const rent = pick(o.rentMonthly, facts.rentMonthly);
  const deposit = pick(o.deposit, facts.deposit);
  const extras = pick(o.extrasMonthly, undefined, { amount: s.rentExtrasMonthly, source: 'default' });
  const monthly = rent.amount + extras.amount;
  return {
    kind: 'rent',
    rent: rent.amount,
    rentSource: rent.source,
    deposit: deposit.amount,
    depositSource: deposit.source,
    extras: { key: 'extras', ...extras },
    monthly,
    upfront: deposit.amount + rent.amount,
    depositMonths: rent.amount > 0 && deposit.amount > 0 ? deposit.amount / rent.amount : undefined,
    incomeShare: incomeOf(s) > 0 ? monthly / incomeOf(s) : undefined,
    incomplete: rent.amount <= 0,
  };
}

export function monthlyCost(
  kind: 'buy' | 'rent',
  facts: ListingFacts,
  overrides: CostOverrides,
  settings: CostSettings,
): MonthlyCost {
  return kind === 'rent' ? rentCost(facts, overrides, settings) : buyCost(facts, overrides, settings);
}

/** Price per m², using what the user expects to pay. */
export function pricePerSqm(cost: MonthlyCost, facts: ListingFacts): number | undefined {
  if (!facts.area) return undefined;
  if (cost.kind === 'buy') return cost.price ? (cost.price + (facts.sharedDebt ?? 0)) / facts.area : undefined;
  return cost.rent ? cost.rent / facts.area : undefined;
}

export { annuityPayment };
