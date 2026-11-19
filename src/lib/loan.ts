/** Annuity mortgage math (the common Norwegian "annuitetslån"). */

/** Monthly payment (interest + principal) for an annuity loan, excluding fees. */
export function annuityPayment(principal: number, ratePct: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = Math.round(years * 12);
  const r = ratePct / 100 / 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/** First month's split of the payment into interest and principal. */
export function firstMonthSplit(principal: number, ratePct: number, years: number) {
  const payment = annuityPayment(principal, ratePct, years);
  const interest = principal * (ratePct / 100 / 12);
  return { payment, interest, principal: payment - interest };
}

/**
 * Effective annual interest rate (effektiv rente) given monthly fees and a
 * one-time setup fee, found by solving for the monthly rate that makes the
 * payments worth exactly what the borrower actually receives.
 */
export function effectiveRate(
  principal: number,
  ratePct: number,
  years: number,
  feeMonthly = 0,
  setupFee = 0,
): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = Math.round(years * 12);
  const pay = annuityPayment(principal, ratePct, years) + feeMonthly;
  const received = principal - setupFee;
  if (received <= 0) return Number.POSITIVE_INFINITY;
  const pv = (i: number) => (i === 0 ? pay * n : (pay * (1 - Math.pow(1 + i, -n))) / i);
  // pv is decreasing in i; bisect.
  let lo = 0;
  let hi = 1;
  if (pv(lo) <= received) return 0;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > received) lo = mid;
    else hi = mid;
  }
  const monthly = (lo + hi) / 2;
  return (Math.pow(1 + monthly, 12) - 1) * 100;
}

/** Everything paid over the loan's life beyond the principal itself. */
export function totalCostOfCredit(
  principal: number,
  ratePct: number,
  years: number,
  feeMonthly = 0,
  setupFee = 0,
): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = Math.round(years * 12);
  return (annuityPayment(principal, ratePct, years) + feeMonthly) * n - principal + setupFee;
}
