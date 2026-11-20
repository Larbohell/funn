/**
 * "What can we afford": the ceiling Norwegian banks work to under the lending
 * rules (utlånsforskriften, FOR-2020-12-09-2648), as amended from
 * 31 December 2024. Checked against regjeringen.no and Finanstilsynet in
 * November 2026. Banks may lend outside these limits for a small share of
 * loans each quarter, and they also check that you can live on what is left,
 * so this is a likely ceiling, never a promise.
 */
import { annuityPayment } from './loan';

export const LENDING_RULES = {
  /** When this set of rules took effect. */
  since: '2024-12-31',
  /** When we last checked that they still apply. */
  checked: '2026-11',
  /** Loan (shared debt included) at most this share of the price. */
  maxLoanToValue: 0.9,
  /** Total debt at most this many times gross yearly income. */
  maxDebtToIncome: 5,
  /** The bank checks you can pay at the current rate plus this... */
  stressAddPct: 3,
  /** ...and at least this rate. */
  stressMinPct: 7,
  lovdata: 'https://lovdata.no/dokument/SF/forskrift/2020-12-09-2648',
  regjeringen: 'https://www.regjeringen.no/no/aktuelt/senker-kravet-til-egenkapital-for-boliglan/id3077641/',
  finanstilsynet: 'https://www.finanstilsynet.no/nyhetsarkiv/rundskriv/2022/praksis-for-lan-til-forbrukere',
} as const;

export interface AffordInput {
  equity: number;
  grossIncomeYearly: number;
  otherDebt: number;
  /** Rate of the loan offer in use, if any, for the stress test. */
  ratePct?: number;
  years?: number;
}

export interface Afford {
  /** Total debt the income allows: 5 × gross income. */
  debtCap: number;
  /** What is left for the home loan and shared debt after other debt. */
  loanCap: number;
  /** Highest Finn "totalpris" the income allows (loan cap + equity). */
  byIncome: number;
  /** Highest totalpris the equity allows (10 % + purchase costs), freehold. */
  byEquityFreehold: number;
  /** Same for co-op and share homes, which pay no stamp duty. */
  byEquityCoop: number;
  /** The likely ceilings, as Finn totalpris (price + costs + shared debt). */
  freehold: number;
  coop: number;
  /** Which rule sets the freehold ceiling. */
  limitedBy: 'income' | 'equity';
  /** The loan at the freehold ceiling and what it costs at the stress rate. */
  loan: number;
  stressRatePct: number;
  stressMonthly: number;
}

const roundDown = (n: number, step = 10_000) => Math.max(0, Math.floor(n / step) * step);

/**
 * Finn's totalpris T = price P + purchase costs C + shared debt FG.
 * Income rule: loan + FG = T − equity ≤ 5 × income − other debt.
 * Equity rule: equity ≥ 10 % × (P + FG) + C = 0.1 × T + 0.9 × C.
 * Freehold: C = 2.5 % of P + 1 300 kr (see cost.ts), so with FG = 0,
 * C = (0.025 T + 1 300) / 1.025. Co-op: C ≈ 5 000 kr.
 */
export function affordability(a: AffordInput): Afford | undefined {
  if (!(a.grossIncomeYearly > 0)) return undefined;
  const R = LENDING_RULES;
  const debtCap = a.grossIncomeYearly * R.maxDebtToIncome;
  const loanCap = Math.max(0, debtCap - Math.max(0, a.otherDebt));
  const byIncome = loanCap + a.equity;
  const share = 1 - R.maxLoanToValue; // 0.1
  // E = share·T + (1 − share)·(0.025·T + 1300)/1.025  →  solve for T.
  const k = 0.025 / 1.025;
  const byEquityFreehold = Math.max(0, (a.equity - (1 - share) * (1300 / 1.025)) / (share + (1 - share) * k));
  const byEquityCoop = Math.max(0, (a.equity - (1 - share) * 5000) / share);
  const freehold = roundDown(Math.min(byIncome, byEquityFreehold));
  const coop = roundDown(Math.min(byIncome, byEquityCoop));
  const loan = Math.max(0, freehold - a.equity);
  const stressRatePct = Math.max((a.ratePct ?? 0) + R.stressAddPct, R.stressMinPct);
  return {
    debtCap,
    loanCap,
    byIncome,
    byEquityFreehold,
    byEquityCoop,
    freehold,
    coop,
    limitedBy: byIncome <= byEquityFreehold ? 'income' : 'equity',
    loan,
    stressRatePct,
    stressMonthly: annuityPayment(loan, stressRatePct, a.years ?? 30),
  };
}

/** Finn's own search, limited to a highest totalpris. */
export function finnSearchUpTo(totalPrice: number): string {
  return `https://www.finn.no/realestate/homes/search.html?price_collective_to=${Math.round(totalPrice)}`;
}
