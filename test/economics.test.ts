/**
 * The money figures, checked against numbers worked out by hand (exact
 * decimal arithmetic, outside this code base), against banks' published
 * examples, and against the Norwegian rules in force in November 2026:
 *
 * - Utlånsforskriften (FOR-2020-12-09-2648) § 7: loans secured on the home,
 *   shared debt included, at most 90 % of its value.
 * - Finansavtaleforskriften (FOR-2022-09-19-1612) § 1-5: effective rate.
 * - Skatteetaten: 22 % tax on ordinary income for 2026; interest,
 *   termingebyr and a co-op owner's share of the shared-debt interest are
 *   deductible (Skatte-ABC R-12, B-9).
 * - Skattedirektoratet's årsrundskriv for dokumentavgift 2026 and Kartverket:
 *   2.5 % of the price plus shared debt for freehold homes, none for co-op
 *   and share homes; 545 kr per registered document, 260 kr for a pantattest.
 * - Husleieloven § 3-5: a deposit of at most six months' rent.
 */
import { describe, expect, it } from 'vitest';
import {
  buyCost,
  CERTIFICATE_FEE,
  DOCUMENT_DUTY,
  estimateSalesCosts,
  finnParts,
  INTEREST_DEDUCTION_RATE,
  MAX_DEPOSIT_MONTHS,
  MIN_EQUITY_SHARE,
  pricePerSqm,
  REGISTRATION_FEE,
  rentCost,
} from '../src/lib/cost';
import { DEFAULT_BORROW, DEFAULT_SETTINGS } from '../src/lib/defaults';
import { canBorrow, compareOffers, splitMonthly, withLoan } from '../src/lib/finance';
import { limitMark } from '../src/lib/fit';
import { sharedCostCovers } from '../src/lib/finn/shared-costs';
import { why } from '../src/lib/explain';
import { afterTaxTip } from '../src/ui/afterTaxTip';
import { setLocale } from '../src/lib/i18n';
import { annuityPayment, effectiveRate, firstMonthSplit, totalCostOfCredit } from '../src/lib/loan';
import type { ListingFacts, LoanOffer, Settings } from '../src/lib/types';

const offer = { offerId: 'o', bank: 'Bank', ratePct: 5, years: 30, feeMonthly: 50 };
const settings = (p: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  equity: 500_000,
  incomeMonthly: 0,
  loan: offer,
  canBorrow: 3_000_000,
  canBorrowSet: true,
  equitySet: true,
  ...p,
});

describe('the 2026 rules', () => {
  it('uses the figures in force', () => {
    expect(MIN_EQUITY_SHARE).toBe(0.1);
    expect(INTEREST_DEDUCTION_RATE).toBe(0.22);
    expect(DOCUMENT_DUTY).toBe(0.025);
    expect(REGISTRATION_FEE).toBe(545);
    expect(CERTIFICATE_FEE).toBe(260);
    expect(MAX_DEPOSIT_MONTHS).toBe(6);
  });
});

describe('annuity loan', () => {
  it('matches hand-worked payments', () => {
    // P·r / (1 − (1 + r)^−n), r = rate / 12, n = years · 12
    expect(annuityPayment(3_000_000, 5, 30)).toBeCloseTo(16_104.6487, 3);
    expect(annuityPayment(2_000_000, 5.33, 25)).toBeCloseTo(12_079.5354, 3);
    expect(annuityPayment(3_488_340, 5, 30)).toBeCloseTo(18_726.1634, 3);
  });
  it('splits the first payment into interest and repayment', () => {
    const s = firstMonthSplit(3_488_340, 5, 30);
    expect(s.interest).toBeCloseTo(14_534.75, 6); // 3 488 340 × 5 % / 12
    expect(s.principal).toBeCloseTo(4_191.4134, 3);
  });
  it('handles no interest, no loan and odd terms', () => {
    expect(annuityPayment(120_000, 0, 10)).toBe(1_000);
    expect(annuityPayment(0, 5, 30)).toBe(0);
    expect(annuityPayment(-1, 5, 30)).toBe(0);
    expect(annuityPayment(1_000_000, 5, 0)).toBe(0);
    expect(firstMonthSplit(0, 5, 30)).toEqual({ payment: 0, interest: 0, principal: 0 });
  });
});

describe('effective rate and cost over the loan', () => {
  it('reproduces Bulder Bank’s published effective rates (no fees)', () => {
    // bulder.no/om-oss/priser: 5.30 / 5.38 / 5.58 % nominal → 5.43 / 5.51 / 5.72 % effective.
    expect(effectiveRate(2_000_000, 5.3, 25)).toBeCloseTo(5.4307, 3);
    expect(effectiveRate(2_000_000, 5.38, 25)).toBeCloseTo(5.5147, 3);
    expect(effectiveRate(2_000_000, 5.58, 25)).toBeCloseTo(5.7249, 3);
  });
  it('reproduces SpareBank 1’s published example', () => {
    // 2 mill. over 25 years at 5.33 % with 65 kr termingebyr: 5.52 % effective.
    expect(effectiveRate(2_000_000, 5.33, 25, 65)).toBeCloseTo(5.5197, 3);
    // Their cost of 1 644 115 kr is within 0.05 % of ours (they round the payment).
    expect(totalCostOfCredit(2_000_000, 5.33, 25, 65)).toBeCloseTo(1_643_360.63, 1);
  });
  it('counts the setup fee and termingebyr the way finansavtaleforskriften § 1-5 says', () => {
    const P = 3_000_000;
    const X = effectiveRate(P, 5, 30, 50, 2_500) / 100;
    expect(X * 100).toBeCloseTo(5.1524, 3);
    // Every payment discounted at X, with months as twelfths of a year, is worth what the borrower receives.
    const pay = annuityPayment(P, 5, 30) + 50;
    let pv = 0;
    for (let k = 1; k <= 360; k++) pv += pay * Math.pow(1 + X, -k / 12);
    expect(pv).toBeCloseTo(P - 2_500, 2);
    expect(totalCostOfCredit(P, 5, 30, 50, 2_500)).toBeCloseTo(2_818_173.53, 1);
  });
  it('is the nominal rate compounded monthly when there are no fees, and 0 with no interest', () => {
    expect(effectiveRate(3_000_000, 5, 30)).toBeCloseTo((Math.pow(1 + 0.05 / 12, 12) - 1) * 100, 6);
    expect(effectiveRate(1_000_000, 0, 10)).toBeCloseTo(0, 6);
  });
});

describe('ranking loan offers', () => {
  const A: LoanOffer = { id: 'a', bank: 'A', ratePct: 5.0, years: 30, feeMonthly: 50, setupFee: 0 };
  const B: LoanOffer = { id: 'b', bank: 'B', ratePct: 5.1, years: 20, feeMonthly: 0, setupFee: 0 };
  const C: LoanOffer = { id: 'c', bank: 'C', ratePct: 5.2, years: 30, feeMonthly: 0, setupFee: 0 };
  it('calls the lowest effective rate cheapest, not the shortest term', () => {
    // A 5.1447 %, B 5.2209 %, C 5.3257 % effective. B costs least over the loan (1.79 mill.)
    // only because it runs 20 years instead of 30.
    const rows = compareOffers(3_000_000, [C, B, A]);
    expect(rows.map((r) => r.o.id)).toEqual(['a', 'b', 'c']);
    expect(rows[0].best).toBe(true);
    expect(rows[0].eff).toBeCloseTo(5.1447, 3);
    expect(rows[1].total).toBeLessThan(rows[0].total);
  });
  it('compares kroner only over the same term', () => {
    const rows = compareOffers(3_000_000, [A, B, C]);
    const by = Object.fromEntries(rows.map((r) => [r.o.id, r]));
    expect(by.b.more).toBe(0);
    // 2 930 397.51 − 2 815 673.53
    expect(by.c.more).toBe(114_724);
    expect(by.a.more).toBe(0);
  });
  it('marks nothing with a single offer, and the monthly is what leaves the account', () => {
    const [only] = compareOffers(3_000_000, [A]);
    expect(only.best).toBe(false);
    expect(only.monthly).toBeCloseTo(16_104.6487 + 50, 3);
  });
});

describe('per-offer loan amounts', () => {
  const A: LoanOffer = { id: 'a', bank: 'A', ratePct: 5.0, years: 30, feeMonthly: 50, setupFee: 0, amount: 3_200_000 };
  const C: LoanOffer = { id: 'c', bank: 'C', ratePct: 5.2, years: 30, feeMonthly: 0, setupFee: 0 };
  it('uses the chosen offer’s amount, else the general amount, else the example', () => {
    expect(canBorrow({ amount: 3_000_000, offers: [A, C], selected: 'a' })).toBe(3_200_000);
    expect(canBorrow({ amount: 3_000_000, offers: [A, C], selected: 'c' })).toBe(3_000_000);
    expect(canBorrow({ amount: 0, offers: [C] })).toBe(DEFAULT_BORROW);
    expect(withLoan(DEFAULT_SETTINGS, { amount: 0, offers: [A] }).canBorrowSet).toBe(true);
    expect(withLoan(DEFAULT_SETTINGS, { amount: 0, offers: [C] }).canBorrowSet).toBe(false);
  });
  it('works each offer out on its own amount, and gives no kroner gap across amounts', () => {
    const rows = compareOffers((o) => o.amount ?? 3_000_000, [A, C]);
    const by = Object.fromEntries(rows.map((r) => [r.o.id, r]));
    expect(by.a.amount).toBe(3_200_000);
    expect(by.c.amount).toBe(3_000_000);
    expect(by.a.best).toBe(true);
    expect(by.c.more).toBe(0);
  });
});

describe('purchase costs', () => {
  it('estimates freehold costs: 2.5 % duty on price and shared debt, deed, mortgage deed and pantattest', () => {
    // 97 250 + 545 + 545 + 260. The agent's own figure was 98 340 (no pantattest).
    expect(estimateSalesCosts(3_890_000, 'Selveier')).toBe(98_600);
    // Duty on 7 438 211 kr = 185 955 kr. The agent's figure was 188 040.
    expect(estimateSalesCosts(6_980_000, 'Selveier', 458_211)).toBe(187_305);
    // Unknown ownership is counted as freehold, the costlier case.
    expect(estimateSalesCosts(3_890_000)).toBe(98_600);
  });
  it('charges no duty for co-op, share and bond homes', () => {
    for (const own of ['Andel', 'Aksje', 'Obligasjon', 'andel ']) expect(estimateSalesCosts(3_000_000, own)).toBe(9_500);
    expect(estimateSalesCosts(0, 'Selveier')).toBe(0);
  });
  it('follows the price you expect to pay: 2.5 % of what you bid over', () => {
    const f: ListingFacts = { askingPrice: 3_890_000, salesCosts: 98_340, ownershipType: 'Selveier' };
    const over = buyCost(f, { price: 4_200_000 }, settings());
    expect(over.salesCosts).toBe(98_340 + 7_750);
    expect(over.salesCostsSource).toBe('estimate');
    expect(buyCost(f, { price: 3_700_000 }, settings()).salesCosts).toBe(98_340 - 4_750);
    expect(buyCost(f, { price: 3_890_000 }, settings()).salesCosts).toBe(98_340);
    expect(buyCost(f, {}, settings()).salesCostsSource).toBe('finn');
    // Your own figure always wins.
    expect(buyCost(f, { price: 4_200_000, salesCosts: 99_000 }, settings()).salesCosts).toBe(99_000);
  });
  it('keeps the figure for co-op homes and new builds, which pay no duty on the price', () => {
    expect(buyCost({ askingPrice: 1_970_000, salesCosts: 1_090, ownershipType: 'Andel' }, { price: 2_100_000 }, settings()).salesCosts).toBe(1_090);
    // A new build pays duty on the plot only: 28 160 kr on a 3.99 mill. flat.
    expect(buyCost({ askingPrice: 3_990_000, salesCosts: 28_160, ownershipType: 'Selveier' }, { price: 4_100_000 }, settings()).salesCosts).toBe(28_160);
  });
  it('raises the duty on shared debt too in a freehold flat', () => {
    const f: ListingFacts = { askingPrice: 6_980_000, salesCosts: 188_040, sharedDebt: 458_211, ownershipType: 'Selveier' };
    expect(buyCost(f, { price: 7_200_000 }, settings()).salesCosts).toBe(188_040 + 5_500);
  });
});

describe('shared debt and purchase costs from Finn’s total price', () => {
  // totalpris = prisantydning + omkostninger + fellesgjeld. Search cards show only the first two.
  it('takes the shared debt from the total when the listing gives the purchase costs', () => {
    const p = finnParts({ askingPrice: 3_070_000, totalPrice: 5_246_047, salesCosts: 1_090, ownershipType: 'Andel' });
    expect(p.sharedDebt).toEqual({ amount: 2_174_957, source: 'finn' });
  });
  it('takes the purchase costs from the total when the listing gives the shared debt', () => {
    const p = finnParts({ askingPrice: 6_980_000, totalPrice: 7_626_251, sharedDebt: 458_211, ownershipType: 'Selveier' });
    expect(p.salesCosts).toEqual({ amount: 188_040, source: 'finn' });
  });
  it('splits a co-op card’s total into shared debt and fees', () => {
    // Real figures: 2 730 000 kr shared debt, 1 090 kr costs.
    const p = finnParts({ askingPrice: 1_970_000, totalPrice: 4_701_090, ownershipType: 'Andel' });
    expect(p.sharedDebt).toEqual({ amount: 2_721_590, source: 'estimate' });
    expect(p.salesCosts).toEqual({ amount: 9_500, source: 'estimate' });
  });
  it('splits a freehold card’s total, with the duty charged on the shared debt too', () => {
    // (646 251 − 174 500 − 1 350) / 1.025 = 458 927.8. Real: 458 211 and 188 040.
    const p = finnParts({ askingPrice: 6_980_000, totalPrice: 7_626_251, ownershipType: 'Selveier' });
    expect(p.sharedDebt).toEqual({ amount: 458_928, source: 'estimate' });
    expect(p.salesCosts).toEqual({ amount: 187_323, source: 'estimate' });
  });
  it('finds no shared debt where the total is just the price and costs', () => {
    expect(finnParts({ askingPrice: 3_890_000, totalPrice: 3_988_340, ownershipType: 'Selveier' }).sharedDebt).toEqual({ amount: 0, source: 'finn' });
    // A new build (duty on the plot only).
    expect(finnParts({ askingPrice: 3_990_000, totalPrice: 4_018_160, ownershipType: 'Selveier' }).salesCosts).toEqual({ amount: 28_160, source: 'estimate' });
    // An agent who put about 18 600 kr of extras in the total: counted as costs, the safe side.
    const p = finnParts({ askingPrice: 2_400_000, totalPrice: 2_479_990, ownershipType: 'Selveier' });
    expect(p.sharedDebt?.amount).toBe(0);
    expect(p.salesCosts?.amount).toBe(79_990);
  });
  it('leaves things alone without a usable total', () => {
    expect(finnParts({ askingPrice: 2_300_000, totalPrice: 2_300_000 }).sharedDebt).toBeUndefined();
    expect(finnParts({ askingPrice: 2_300_000 }).salesCosts).toBeUndefined();
    expect(finnParts({ totalPrice: 5_246_047, salesCosts: 1_090, sharedDebt: 2_174_957 }).asking).toBe(3_070_000);
  });
});

describe('a freehold home, worked by hand', () => {
  // 3 890 000 asking, 98 340 costs (Finn), 450 kr shared costs, 20 127 kr municipal fees a year.
  const f: ListingFacts = { askingPrice: 3_890_000, salesCosts: 98_340, totalPrice: 3_988_340, sharedCostMonthly: 450, municipalFeesYearly: 20_127, ownershipType: 'Selveier' };
  const c = buyCost(f, {}, settings());
  it('borrows the price and costs less the equity', () => {
    expect(c.loan).toBe(3_488_340);
    expect(c.total).toBe(3_988_340); // Finn's totalpris
    expect(c.sharedDebt).toBe(0);
  });
  it('adds up the month: payment, termingebyr, shared costs, municipal fees', () => {
    expect(c.loanPayment).toBeCloseTo(18_726.1634, 3);
    expect(c.loanFee).toBe(50);
    expect(c.municipal.amount).toBeCloseTo(1_677.25, 6);
    expect(c.monthly).toBeCloseTo(18_726.1634 + 50 + 450 + 1_677.25, 3);
  });
  it('deducts 22 % of the first month’s interest and termingebyr', () => {
    expect(c.taxDeduction).toBeCloseTo((14_534.75 + 50) * 0.22, 6); // 3 208.645
    expect(c.monthlyAfterTax).toBeCloseTo(c.monthly - 3_208.645, 3);
  });
  it('needs 10 % of the price plus the costs in equity', () => {
    expect(c.equityNeeded).toBe(389_000 + 98_340);
    expect(c.equityShortfall).toBe(0);
    expect(buyCost(f, {}, settings({ equity: 400_000 })).equityShortfall).toBe(87_340);
  });
});

describe('a co-op flat with shared debt, worked by hand', () => {
  const f: ListingFacts = {
    askingPrice: 1_970_000,
    salesCosts: 1_090,
    sharedDebt: 2_730_000,
    totalPrice: 4_701_090,
    sharedCostMonthly: 18_975,
    municipalFeesYearly: 19_281,
    municipalInShared: true,
    ownershipType: 'Andel',
    area: 78,
  };
  const c = buyCost(f, {}, settings({ equity: 300_000 }));
  it('counts the shared debt in the equity rule and the total', () => {
    expect(c.equityNeeded).toBe(470_000 + 1_090); // 10 % of 4 700 000 + costs
    expect(c.equityShortfall).toBe(171_090);
    expect(c.total).toBe(4_701_090);
    expect(c.loan).toBe(1_671_090);
  });
  it('does not count municipal fees the shared costs already pay', () => {
    expect(c.municipal.amount).toBe(0);
    expect(c.municipalParts).toEqual({ fees: 'shared' });
    expect(c.monthly).toBeCloseTo(8_970.7725 + 50 + 18_975, 3);
  });
  it('deducts the interest on your share of the shared debt as well', () => {
    expect(c.sharedInterest).toBeCloseTo(11_375, 6); // 2 730 000 × 5 % / 12
    expect(c.taxDeduction).toBeCloseTo((6_962.875 + 50 + 11_375) * 0.22, 6); // 4 045.33
  });
  it('never puts more shared-debt interest in than the shared costs themselves', () => {
    expect(buyCost({ ...f, sharedCostMonthly: 3_000 }, {}, settings({ equity: 300_000 })).sharedInterest).toBe(3_000);
    expect(buyCost({ ...f, sharedCostMonthly: undefined }, {}, settings({ equity: 300_000 })).sharedInterest).toBe(0);
  });
  it('prices it per m² with the shared debt', () => {
    expect(pricePerSqm(c, f)).toBeCloseTo(60_256.41, 2);
  });
  it('explains the deduction in your own numbers', () => {
    setLocale('nb');
    const note = why.afterTax(c)!.replace(/\u00a0/g, ' ');
    expect(note).toContain('om lag 4 045 kr lavere');
    expect(note).toContain('22 % av 7 013 kr i renter og termingebyr og 11 375 kr i renter på fellesgjelden');
    expect(why.afterTax(c, true)).toContain('skatten deres');
    expect(why.afterTax({ ...c, taxDeduction: 0 })).toBeUndefined();
  });
  it('shows the first month behind "etter rentefradrag" in sums that add up to the line', () => {
    setLocale('nb');
    const tip = afterTaxTip(c, false);
    expect(tip['data-bb-tip']).toContain('22 % av rentene og termingebyret tilbake i lavere skatt');
    // 27 995.77 a month, 18 387.88 deductible, 4 045.33 back: shown as 28 000 − 4 050 = 23 950.
    expect(tip['data-bb-tip-rows'].replace(/\u00a0/g, ' ').split('\n')).toEqual([
      'I måneden\t28 000 kr',
      'Av dette renter og termingebyr\t18 390 kr',
      'Tilbake i lavere skatt\t−4 050 kr',
      '=Etter rentefradrag\t23 950 kr',
    ]);
    expect(afterTaxTip(c, true)['data-bb-tip']).toMatch(/^Dere får/);
    expect(afterTaxTip({ ...c, taxDeduction: 0 }, false)).toEqual({});
  });
});

describe('a co-op flat seen only on a search card', () => {
  const card: ListingFacts = { askingPrice: 1_970_000, totalPrice: 4_701_090, sharedCostMonthly: 18_975, ownershipType: 'Andel' };
  it('is over what you can buy for, counting the shared debt', () => {
    const s = settings({ equity: 300_000, canBorrow: 3_000_000 });
    const c = buyCost(card, {}, s);
    expect(c.total).toBe(4_701_090);
    expect(c.sharedDebtSource).toBe('estimate');
    expect(limitMark(c, card, s)).toEqual({ kind: 'limit', over: 4_701_090 - 3_300_000 });
  });
  it('needs equity for the shared debt too', () => {
    const s = settings({ equity: 300_000, canBorrow: 10_000_000 });
    const c = buyCost(card, {}, s);
    // 10 % of (1 970 000 + 2 721 590) + 9 500
    expect(c.equityNeeded).toBe(478_659);
    expect(limitMark(c, card, s)).toEqual({ kind: 'equity', over: 178_659 });
  });
});

describe('municipal fees in the shared costs', () => {
  it('reads what the shared costs pay', () => {
    expect(sharedCostCovers('Felleskostnadene inkluderer renter og avdrag på fellesgjeld, kommunale avgifter, forsikring og eiendomsskatt.')).toEqual({ municipal: true, estateTax: true });
    expect(sharedCostCovers('Driftskostnader, kabel-TV/bredbånd, forsikringer, kommunale avgifter m.m.')).toEqual({ municipal: true, estateTax: false });
    expect(sharedCostCovers('Felleskostnader inkluderer kommunale avgifter, men ikke eiendomsskatt.')).toEqual({ municipal: true, estateTax: false });
  });
  it('does not mistake fees billed separately for fees in the shared costs', () => {
    expect(sharedCostCovers('Felleskostnadene dekker renter på fellesgjeld og bygningsforsikring. Eiendomsskatt faktureres separat.')).toEqual({ municipal: false, estateTax: false });
    expect(sharedCostCovers('Prognose for kommunale avgifter er kr 7 274 for inneværende år. Fellesutgiftene dekker drift og forsikring.')).toEqual({ municipal: false, estateTax: false });
    expect(sharedCostCovers('Kommunale avgifter kr 12 000 pr. år.')).toEqual({ municipal: false, estateTax: false });
    expect(sharedCostCovers('Kommunale avgifter kommer i tillegg.')).toEqual({ municipal: false, estateTax: false });
    expect(sharedCostCovers('')).toEqual({});
    expect(sharedCostCovers(undefined)).toEqual({});
  });
  it('counts only the part the shared costs don’t pay', () => {
    const base: ListingFacts = { askingPrice: 3_000_000, salesCosts: 76_350, municipalFeesYearly: 12_000, estateTaxYearly: 4_828, ownershipType: 'Selveier' };
    expect(buyCost(base, {}, settings()).municipal.amount).toBeCloseTo((12_000 + 4_828) / 12, 6);
    const fees = buyCost({ ...base, municipalInShared: true }, {}, settings());
    expect(fees.municipal.amount).toBeCloseTo(402.3333, 3);
    expect(fees.municipalParts).toEqual({ fees: 'shared', estateTax: 'own' });
    const both = buyCost({ ...base, municipalInShared: true, estateTaxInShared: true }, {}, settings());
    expect(both.municipal).toEqual({ key: 'municipal', amount: 0, source: 'finn' });
    // Your own figure replaces it all.
    expect(buyCost({ ...base, municipalInShared: true }, { municipalMonthly: 900 }, settings()).municipal.amount).toBe(900);
  });
});

describe('missing data', () => {
  it('says what is missing instead of making up a cost', () => {
    expect(buyCost({}, {}, settings()).missing).toBe('price');
    const noOffer = buyCost({ askingPrice: 3_000_000, ownershipType: 'Selveier' }, {}, settings({ loan: undefined }));
    expect(noOffer.missing).toBe('offer');
    expect(noOffer.incomplete).toBe(true);
    expect(noOffer.loanPayment).toBe(0);
    expect(noOffer.taxDeduction).toBe(0);
    // The price-only figures still hold.
    expect(noOffer.equityNeeded).toBe(300_000 + 76_350);
  });
  it('needs no offer when the equity pays it all', () => {
    const c = buyCost({ askingPrice: 1_000_000, salesCosts: 26_350 }, {}, settings({ loan: undefined, equity: 2_000_000 }));
    expect(c.loan).toBe(0);
    expect(c.missing).toBeUndefined();
    expect(c.loanFee).toBe(0);
  });
});

describe('buying together', () => {
  const names = { me: 'Du', partner: 'Partner' };
  const together = settings({ together: true, myName: 'Lars', partner: { name: 'Kari', equity: 0, incomeMonthly: 0 } });
  it('splits the month so the parts add up to the total shown', () => {
    // 10 005 kr shows as 10 010 kr; the parts must say the same.
    const parts = splitMonthly({ ...together, payBy: 'equal' }, 10_005, names, 'buy', 10)!;
    expect(parts.map((p) => p.amount)).toEqual([5_000, 5_010]);
    const owned = splitMonthly({ ...together, payBy: 'ownership', ownershipPct: 60 }, 16_104.65, names, 'buy', 10)!;
    expect(owned.map((p) => p.amount)).toEqual([9_660, 6_440]);
    expect(owned[0].amount + owned[1].amount).toBe(16_100);
  });
  it('uses both buyers’ equity', () => {
    const c = buyCost({ askingPrice: 3_000_000, salesCosts: 76_350 }, {}, { ...together, household: { equity: 800_000, incomeMonthly: 0 } });
    expect(c.loan).toBe(3_000_000 + 76_350 - 800_000);
    expect(c.equity).toBe(800_000);
  });
});

describe('renting', () => {
  it('flags a deposit above six months’ rent', () => {
    const c = rentCost({ rentMonthly: 10_000, deposit: 66_000 }, {}, settings());
    expect(c.depositMonths).toBeCloseTo(6.6, 6);
    expect(c.depositMonths! > MAX_DEPOSIT_MONTHS).toBe(true);
    expect(c.upfront).toBe(76_000);
  });
});
