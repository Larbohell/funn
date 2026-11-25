/**
 * The month, read the way people feel it: what you're paid, what the home
 * takes, and what's left for everything else. The home splits into
 * bokostnad (money out the window: interest after the tax deduction, fees,
 * felleskostnader, kommunale avgifter) and nedbetaling (the repayment, which
 * you can see as saving in the home). Renting is all bokostnad.
 *
 * Three verdicts, hardest first: over what you can buy for (fit.ts
 * limitMark), less left than you want today ('tight'), and fine today but
 * too little left if the rate rises three points ('fragile', the banks' own
 * stress test). All first-month figures, assuming an annuity loan.
 */
import type { MonthlyCost } from './cost';
import { firstMonthSplit } from './loan';
import type { Settings } from './types';

/** Utlånsforskriften § 5: banks test the loan at the rate plus 3 points, but at least 7 %. */
export const STRESS_ADD_PCT = 3;
export const STRESS_MIN_PCT = 7;
export const stressRate = (ratePct: number) => Math.max(ratePct + STRESS_ADD_PCT, STRESS_MIN_PCT);

type MonthSettings = Pick<Settings, 'incomeMonthly' | 'leftMonthly' | 'budgetMonthly' | 'household'>;

/** Net monthly pay, both buyers' when together. 0 = not given. */
export const payOf = (s: MonthSettings) => s.household?.incomeMonthly ?? s.incomeMonthly;

/**
 * What you want left each month. An old "Budsjett i måneden" still counts,
 * as pay minus that budget, until the new number is set.
 */
export function wantLeft(s: MonthSettings): number {
  if (s.leftMonthly > 0) return s.leftMonthly;
  const pay = payOf(s);
  return s.budgetMonthly > 0 && pay > 0 ? Math.max(0, pay - s.budgetMonthly) : 0;
}

/** "Villig til å bruke på boligen": the most the home may take, pay minus what you want left. */
export function forHome(s: MonthSettings): number {
  const pay = payOf(s);
  return pay > 0 ? Math.max(0, pay - wantLeft(s)) : 0;
}

export type MonthVerdict =
  /** Already today, less left than you want (or the home takes more than your pay). */
  | 'tight'
  /** Fine today, but with the rate 3 points up there'd be less left than you want. */
  | 'fragile';

export interface MonthSplit {
  pay: number;
  /** Money out the window: interest after the deduction, termingebyr, felleskostnader, kommunale avgifter; or the rent. */
  bo: number;
  /** The repayment part of the loan payment. 0 when renting. */
  ned: number;
  /** Pay minus bokostnad and nedbetaling. Can be negative. */
  left: number;
  /** What you want left, 0 if not given. */
  want: number;
  /** How much more the month costs at the stress rate (after the deduction). 0 when renting. */
  extra: number;
  /** What's left at the stress rate. */
  leftStress: number;
  /** The stress-test rate used, in percent. */
  stressPct?: number;
  verdict?: MonthVerdict;
}

/**
 * The month for one home, or undefined while there's no pay to count from or
 * the cost isn't known (no price, rent or loan offer).
 */
export function monthSplit(cost: MonthlyCost | undefined, s: MonthSettings): MonthSplit | undefined {
  const pay = payOf(s);
  if (!cost || cost.incomplete || pay <= 0) return undefined;
  const want = wantLeft(s);
  if (cost.kind === 'rent') {
    const left = pay - cost.monthly;
    return { pay, bo: cost.monthly, ned: 0, left, want, extra: 0, leftStress: left, verdict: left < want || left < 0 ? 'tight' : undefined };
  }
  const ned = cost.principalPaid;
  const bo = cost.monthlyAfterTax - ned;
  const left = pay - bo - ned;
  let extra = 0;
  let stressPct: number | undefined;
  if (cost.loanTerms && cost.loan > 0) {
    stressPct = stressRate(cost.loanTerms.ratePct);
    const hi = firstMonthSplit(cost.loan, stressPct, cost.loanTerms.years);
    // The housing company's loan follows the rates too: felleskostnadene rise by
    // the extra interest on your share of the shared debt, which is deductible.
    const sharedRise = cost.sharedDebt > 0 && cost.shared.amount > 0 ? (cost.sharedDebt * (stressPct - cost.loanTerms.ratePct)) / 100 / 12 : 0;
    const sharedInterest = cost.sharedInterest + sharedRise;
    const deduction = (hi.interest + cost.loanFee + sharedInterest) * cost.taxRate;
    const afterTax = hi.payment + cost.loanFee + cost.shared.amount + sharedRise + cost.municipal.amount - deduction;
    extra = Math.max(0, afterTax - cost.monthlyAfterTax);
  }
  const leftStress = left - extra;
  const verdict: MonthVerdict | undefined = left < want || left < 0 ? 'tight' : want > 0 && leftStress < want ? 'fragile' : undefined;
  return { pay, bo, ned, left, want, extra, leftStress, stressPct, verdict };
}
