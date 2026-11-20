import { firstMonthSplit } from './loan';
import type { CostOverrides, ListingFacts, LoanTerms, Settings } from './types';

/*
 * Norwegian rules and figures the cost model uses, checked against the
 * sources in November 2026. Update them when the rules change.
 */

/**
 * Utlånsforskriften § 7 (FOR-2020-12-09-2648, in force since 31 Dec 2024): a
 * mortgage may be at most 90 % of the home's value, and every loan secured on
 * the home counts, shared debt (fellesgjeld) included. So the buyer needs
 * 10 % of the price with shared debt, plus the purchase costs.
 */
export const MIN_EQUITY_SHARE = 0.1;
/**
 * Skatt på alminnelig inntekt for 2026 is 22 % (18.5 % in Finnmark and seven
 * Nord-Troms municipalities). Interest is deductible, and so are fees closely
 * tied to the loan such as termingebyr (Skatte-ABC R-12-6.10), and a co-op
 * owner's share of the interest on the shared debt (Skatte-ABC B-9).
 */
export const INTEREST_DEDUCTION_RATE = 0.22;
/**
 * Dokumentavgift: 2.5 % of the market value of a freehold home, the buyer's
 * share of shared debt included (Skattedirektoratet's årsrundskriv for 2026,
 * Kartverket). Co-op (andel), share (aksje) and bond (obligasjon) homes pay
 * none; new builds pay it on the plot's value only.
 */
export const DOCUMENT_DUTY = 0.025;
/** Kartverket's fee for registering one document in 2026: a deed, a co-op share transfer or a mortgage deed. */
export const REGISTRATION_FEE = 545;
/** Kartverket's fee for a confirmed land register extract (pantattest) in 2026. */
export const CERTIFICATE_FEE = 260;
/** Freehold fees besides the duty: the deed, one mortgage deed and a pantattest. */
const FREEHOLD_FEES = 2 * REGISTRATION_FEE + CERTIFICATE_FEE;
/**
 * Co-op and share homes: 2 × 545 kr to register the share and the mortgage
 * deed, plus in most co-ops a fee for the right of first refusal and the
 * change of owner. In a sample of 11 co-op and share listings on Finn in
 * November 2026, most came to 9 496 kr, a few to 1 090 kr and one to
 * 18 696 kr. Used only when Finn has no figure; the higher common figure
 * keeps the equity needed on the safe side.
 */
const SHARE_FEES = 9_500;
/**
 * When a search card's total price is split into purchase costs and shared
 * debt by estimate, a remainder below this is more likely a fee (some
 * agents put buyer's insurance into the total) than debt. Counting it as a
 * purchase cost keeps the equity needed on the safe side.
 */
const MIN_DERIVED_DEBT = 25_000;
/** Below this, a remainder in Finn's own total price is rounding, not debt. */
const MIN_EXACT_DEBT = 1_000;

export type CostSource = 'finn' | 'you' | 'estimate' | 'default' | 'missing';

export interface CostLine<K extends string = string> {
  key: K;
  amount: number;
  source: CostSource;
}

/** Where the yearly municipal bills went: into this line, or into the shared costs. */
export interface MunicipalParts {
  fees?: 'own' | 'shared';
  estateTax?: 'own' | 'shared';
}

export interface BuyCost {
  kind: 'buy';
  price: number;
  priceSource: CostSource;
  salesCosts: number;
  salesCostsSource: CostSource;
  /** The buyer's share of the housing company's debt (fellesgjeld). */
  sharedDebt: number;
  sharedDebtSource: CostSource;
  /** Price, purchase costs and shared debt: what the home costs in all (Finn's totalpris at the asking price). */
  total: number;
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
  municipalParts: MunicipalParts;
  /** Monthly total before tax effects. */
  monthly: number;
  /**
   * First month's interest on the shared debt, estimated with the loan
   * offer's rate (the listing doesn't give the housing company's rate). It is
   * paid through the shared costs and is deductible too.
   */
  sharedInterest: number;
  /** First month's tax deduction: 22 % of the interest, termingebyr and shared-debt interest. */
  taxDeduction: number;
  /** Monthly total after the tax deduction (first month). */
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
  'equity' | 'loan' | 'household' | 'incomeMonthly'
>;

type Part = { amount: number; source: CostSource };

/** Household totals when buying together, else the single buyer's own. */
const equityOf = (s: CostSettings) => s.household?.equity ?? s.equity;
const incomeOf = (s: CostSettings) => s.household?.incomeMonthly ?? s.incomeMonthly;

const isNum = (v: number | undefined): v is number => v != null && Number.isFinite(v);

function pick(override: number | undefined, finn: number | undefined, fallback?: Part): Part {
  if (isNum(override)) return { amount: override, source: 'you' };
  if (isNum(finn)) return { amount: finn, source: 'finn' };
  return fallback ?? { amount: 0, source: 'missing' };
}

/** Co-op (andel), share (aksje) and bond (obligasjon) homes pay no document duty; anything else, unknown included, is counted as freehold. */
export function paysDocumentDuty(ownershipType?: string): boolean {
  return !/andel|aksje|obligasjon/i.test(ownershipType ?? '');
}

/**
 * Purchase costs when Finn doesn't list them: for freehold, 2.5 % document
 * duty on the price with shared debt plus registration fees; for co-op and
 * share homes, fees only.
 */
export function estimateSalesCosts(price: number, ownershipType?: string, sharedDebt = 0): number {
  if (!price) return 0;
  if (!paysDocumentDuty(ownershipType)) return SHARE_FEES;
  return Math.round((price + Math.max(0, sharedDebt)) * DOCUMENT_DUTY) + FREEHOLD_FEES;
}

/**
 * Finn's own numbers at the asking price: the asking price, the purchase
 * costs and the shared debt. Search cards show only the asking price and the
 * total price (totalpris = prisantydning + omkostninger + fellesgjeld), so a
 * missing part is worked out from the total. When both are missing, the
 * difference is split using our estimate of the purchase costs: without
 * that, a co-op flat with millions in shared debt would look like a bargain.
 */
export function finnParts(facts: ListingFacts): { asking?: number; salesCosts?: Part; sharedDebt?: Part } {
  let salesCosts: Part | undefined = isNum(facts.salesCosts) && facts.salesCosts >= 0 ? { amount: facts.salesCosts, source: 'finn' } : undefined;
  let sharedDebt: Part | undefined = isNum(facts.sharedDebt) && facts.sharedDebt >= 0 ? { amount: facts.sharedDebt, source: 'finn' } : undefined;
  const asking =
    facts.askingPrice ??
    (isNum(facts.totalPrice) && salesCosts ? facts.totalPrice - salesCosts.amount - (sharedDebt?.amount ?? 0) : undefined);
  // Purchase costs plus shared debt, by Finn's total price.
  const extra = asking && isNum(facts.totalPrice) ? facts.totalPrice - asking : 0;
  if (asking && extra > 0) {
    if (salesCosts && !sharedDebt) {
      const d = extra - salesCosts.amount;
      sharedDebt = { amount: d >= MIN_EXACT_DEBT ? Math.round(d) : 0, source: 'finn' };
    } else if (!salesCosts && sharedDebt) {
      if (extra - sharedDebt.amount > 0) salesCosts = { amount: extra - sharedDebt.amount, source: 'finn' };
    } else if (!salesCosts && !sharedDebt) {
      // Freehold: the duty is 2.5 % of price plus shared debt, so
      // extra = 2.5 % × (asking + debt) + fees + debt.
      const d = paysDocumentDuty(facts.ownershipType)
        ? (extra - asking * DOCUMENT_DUTY - FREEHOLD_FEES) / (1 + DOCUMENT_DUTY)
        : extra - SHARE_FEES;
      const debt = d >= MIN_DERIVED_DEBT ? Math.round(d) : 0;
      sharedDebt = { amount: debt, source: debt ? 'estimate' : 'finn' };
      salesCosts = { amount: extra - debt, source: 'estimate' };
    }
  }
  return { asking, salesCosts, sharedDebt };
}

/**
 * The purchase costs at the price you expect to pay. The document duty is
 * 2.5 % of the price, so bidding 300 000 kr over asking adds 7 500 kr. New
 * builds (duty on the plot only) and co-op homes (no duty) keep Finn's figure.
 */
function salesCostsAt(price: number, asking: number, atAsking: Part, sharedDebt: number, ownershipType?: string): Part {
  if (price === asking || !paysDocumentDuty(ownershipType)) return atAsking;
  const fullDuty = atAsking.amount >= (asking + sharedDebt) * DOCUMENT_DUTY * 0.9;
  if (!fullDuty) return atAsking;
  return { amount: Math.max(0, Math.round(atAsking.amount + (price - asking) * DOCUMENT_DUTY)), source: 'estimate' };
}

/**
 * Kommunale avgifter and eiendomsskatt per month, leaving out what the
 * listing says the shared costs already pay.
 */
function municipalOf(facts: ListingFacts): { monthly?: number; parts: MunicipalParts } {
  const parts: MunicipalParts = {};
  let yearly: number | undefined;
  const add = (v: number | undefined, inShared: boolean | undefined, key: keyof MunicipalParts) => {
    if (!isNum(v)) return;
    parts[key] = inShared ? 'shared' : 'own';
    yearly = (yearly ?? 0) + (inShared ? 0 : v);
  };
  add(facts.municipalFeesYearly, facts.municipalInShared, 'fees');
  add(facts.estateTaxYearly, facts.estateTaxInShared, 'estateTax');
  return { monthly: yearly == null ? undefined : yearly / 12, parts };
}

export function buyCost(facts: ListingFacts, o: CostOverrides, s: CostSettings): BuyCost {
  const parts = finnParts(facts);
  const price = pick(o.price, parts.asking);
  const debt: Part = parts.sharedDebt ?? { amount: 0, source: 'missing' };
  const sharedDebt = debt.amount;
  const salesCosts: Part = isNum(o.salesCosts)
    ? { amount: o.salesCosts, source: 'you' }
    : parts.salesCosts
      ? price.source === 'you' && parts.asking
        ? salesCostsAt(price.amount, parts.asking, parts.salesCosts, sharedDebt, facts.ownershipType)
        : parts.salesCosts
      : { amount: estimateSalesCosts(price.amount, facts.ownershipType, sharedDebt), source: price.amount ? 'estimate' : 'missing' };
  const shared = pick(o.sharedCostMonthly, facts.sharedCostMonthly, { amount: 0, source: 'missing' });
  const muni = municipalOf(facts);
  const municipal = pick(o.municipalMonthly, muni.monthly, { amount: 0, source: 'missing' });

  const equity = equityOf(s);
  // Purchase costs are paid when you buy, so they come out of the equity before the loan.
  const loan = Math.max(0, price.amount + salesCosts.amount - equity);
  // Without an offer there is no rate to use: leave the loan out and say so.
  const terms = s.loan;
  const split = terms ? firstMonthSplit(loan, terms.ratePct, terms.years) : { payment: 0, interest: 0, principal: 0 };
  const loanFee = loan > 0 && terms ? terms.feeMonthly : 0;
  const missing = price.amount <= 0 ? 'price' : loan > 0 && !terms ? 'offer' : undefined;
  const monthly = split.payment + loanFee + shared.amount + municipal.amount;
  // The shared costs pay the interest on the shared debt, and it is deductible like your own.
  // Never more than the shared costs themselves, in case the listing's numbers disagree.
  const sharedInterest = terms && sharedDebt > 0 && shared.amount > 0 ? Math.min(shared.amount, (sharedDebt * terms.ratePct) / 100 / 12) : 0;
  const taxDeduction = (split.interest + loanFee + sharedInterest) * INTEREST_DEDUCTION_RATE;

  // Banks count the share of joint debt (fellesgjeld) as part of the price.
  const equityNeeded = Math.ceil((price.amount + sharedDebt) * MIN_EQUITY_SHARE + salesCosts.amount);

  return {
    kind: 'buy',
    price: price.amount,
    priceSource: price.source,
    salesCosts: salesCosts.amount,
    salesCostsSource: salesCosts.source,
    sharedDebt,
    sharedDebtSource: debt.source,
    total: price.amount + salesCosts.amount + sharedDebt,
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
    municipalParts: isNum(o.municipalMonthly) ? {} : muni.parts,
    monthly,
    sharedInterest,
    taxDeduction,
    monthlyAfterTax: monthly - taxDeduction,
    incomeShare: incomeOf(s) > 0 ? monthly / incomeOf(s) : undefined,
    incomplete: !!missing,
    missing,
    loanTerms: terms,
  };
}

export function rentCost(facts: ListingFacts, o: CostOverrides, s: CostSettings): RentCost {
  const rent = pick(o.rentMonthly, facts.rentMonthly);
  const deposit = pick(o.deposit, facts.deposit);
  const monthly = rent.amount;
  return {
    kind: 'rent',
    rent: rent.amount,
    rentSource: rent.source,
    deposit: deposit.amount,
    depositSource: deposit.source,
    monthly,
    upfront: deposit.amount + rent.amount,
    depositMonths: rent.amount > 0 && deposit.amount > 0 ? deposit.amount / rent.amount : undefined,
    incomeShare: incomeOf(s) > 0 ? monthly / incomeOf(s) : undefined,
    incomplete: rent.amount <= 0,
  };
}

/** Husleieloven § 3-5: a deposit may be at most six months' rent. */
export const MAX_DEPOSIT_MONTHS = 6;

export function monthlyCost(
  kind: 'buy' | 'rent',
  facts: ListingFacts,
  overrides: CostOverrides,
  settings: CostSettings,
): MonthlyCost {
  return kind === 'rent' ? rentCost(facts, overrides, settings) : buyCost(facts, overrides, settings);
}

/** Price per m², using what the user expects to pay, shared debt included. */
export function pricePerSqm(cost: MonthlyCost, facts: ListingFacts): number | undefined {
  if (!facts.area) return undefined;
  if (cost.kind === 'buy') return cost.price ? (cost.price + cost.sharedDebt) / facts.area : undefined;
  return cost.rent ? cost.rent / facts.area : undefined;
}

export { annuityPayment } from './loan';
