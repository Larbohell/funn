/**
 * Turns the couple's answers, Finances and the chosen home into the settled
 * terms the agreement text is written from. Every blank answer falls back to
 * what Funn already knows, so nothing is asked twice.
 */
import { estimateSalesCosts } from '../cost';
import { activeOffer, myShare } from '../finance';
import type { OffersState, Settings, TrackedListing } from '../types';
import type { AgreementDraft, AgreementHome, FamilyHelp, Tenure } from './types';

export interface Terms {
  a: string;
  b: string;
  bornA: string;
  bornB: string;
  children: AgreementDraft['children'];
  home?: AgreementHome;
  tenure: Tenure;
  price?: number;
  salesCosts?: number;
  /** Co-op and share homes only. */
  sharedDebt?: number;
  takeover: string;
  gnr: string;
  bnr: string;
  snr: string;
  kommune: string;
  company: string;
  shareNo: string;
  orgNo: string;
  equityA: number;
  equityB: number;
  helpA: FamilyHelp;
  helpB: FamilyHelp;
  loan?: number;
  bank: string;
  loanHolder: AgreementDraft['loanHolder'];
  /** First person's ownership share, whole percent. */
  shareA: number;
  /** First person's part of the running costs, whole percent. */
  payA: number;
  /** Ownership share the equity alone would give the first person, whole percent (undefined without equity). */
  equityShareA?: number;
  /** Ownership doesn't follow the equity split (by a whole percent or more). */
  mismatch: boolean;
  /** Each gets their equity back before the rest is split. Only meaningful with a mismatch. */
  equityFirst: boolean;
  /** The equity paid back first follows KPI. Only with equityFirst. */
  inflation: boolean;
  stays: AgreementDraft['stays'];
  months: number;
}

/** Finn's ownership label to the four kinds of tenure the agreement words differently. */
export function tenureOf(ownershipType: string | undefined): Tenure {
  const s = ownershipType ?? '';
  if (/andel/i.test(s)) return 'andel';
  if (/aksje/i.test(s)) return 'aksje';
  if (/obligasjon/i.test(s)) return 'obligasjon';
  return 'selveier';
}

/** Co-op, share and bond homes carry shared debt and are not in the land register by matrikkel number. */
export const isCompany = (t: Tenure) => t !== 'selveier';

/** A saved listing as the home of an agreement: a copy of what the agreement needs. */
export function homeFromListing(l: TrackedListing, source: AgreementHome['source'] = 'saved'): AgreementHome {
  const f = l.facts;
  return {
    id: l.id,
    source,
    address: (f.address ?? f.title ?? '').trim(),
    postalCode: f.postalCode ?? '',
    city: f.city ?? '',
    tenure: tenureOf(f.ownershipType),
    // The user's own expected price (bid) is the best guess of what they paid.
    askingPrice: l.overrides.price ?? f.askingPrice,
    salesCosts: l.overrides.salesCosts ?? f.salesCosts,
    sharedDebt: f.sharedDebt,
  };
}

const clampPct = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

/** The bank's name from the offer in use, unless it is only the user's own estimate. */
function bankName(offers: OffersState | undefined): string {
  const o = activeOffer(offers);
  if (!o) return '';
  return /^(mitt anslag|my estimate)$/i.test(o.bank.trim()) ? '' : o.bank.trim();
}

export function terms(d: AgreementDraft, s: Settings, offers: OffersState | undefined): Terms {
  const home = d.home;
  const tenure = home?.tenure ?? 'selveier';
  const price = d.price ?? home?.askingPrice;
  const salesCosts = d.salesCosts ?? home?.salesCosts ?? (price ? estimateSalesCosts(price, tenure, home?.sharedDebt) : undefined);
  const sharedDebt = isCompany(tenure) ? (d.sharedDebt ?? home?.sharedDebt) : undefined;
  const equityA = d.equityA ?? s.equity ?? 0;
  const equityB = d.equityB ?? (s.together ? s.partner.equity : 0) ?? 0;
  const equity = equityA + equityB;
  // The bank loan pays what the equity doesn't: the price and the purchase
  // costs. Shared debt in a co-op is the co-op's loan, not theirs.
  const loan = d.loan ?? (price != null ? Math.max(0, price + (salesCosts ?? 0) - equity) : undefined);
  // Both own a part: an agreement about a home one of them owns alone is a different document.
  const shareA = Math.min(99, Math.max(1, clampPct(d.ownershipPct ?? s.ownershipPct)));
  const fromFinances = () => myShare({ ...s, ownershipPct: shareA }) * 100;
  const payA = clampPct(d.payMode === 'own' ? shareA : d.payMode === 'equal' ? 50 : d.payMode === 'other' ? (d.payPct ?? fromFinances()) : fromFinances());
  const equityShareA = equity > 0 ? clampPct((equityA / equity) * 100) : undefined;
  const mismatch = equityShareA != null && equityShareA !== shareA && Math.abs(equityA - (shareA / 100) * equity) >= 1000;
  return {
    a: s.myName.trim(),
    b: s.partner.name.trim(),
    bornA: d.bornA.trim(),
    bornB: d.bornB.trim(),
    children: d.children,
    home,
    tenure,
    price,
    salesCosts,
    sharedDebt,
    takeover: d.takeover,
    gnr: d.gnr.trim(),
    bnr: d.bnr.trim(),
    snr: d.snr.trim(),
    kommune: d.kommune.trim(),
    company: d.company.trim(),
    shareNo: d.shareNo.trim(),
    orgNo: d.orgNo.trim(),
    equityA,
    equityB,
    helpA: d.helpA,
    helpB: d.helpB,
    loan,
    bank: d.bank.trim() || bankName(offers),
    loanHolder: d.loanHolder,
    shareA,
    payA,
    equityShareA,
    mismatch,
    equityFirst: mismatch && d.equityFirst,
    inflation: mismatch && d.equityFirst && d.inflation,
    stays: d.stays,
    months: d.months,
  };
}

/**
 * How a net amount is shared, per § 6 of the agreement: first each gets back
 * what they put in that is repaid first (their equity when `equityFirst`,
 * plus logged later contributions), then the rest, or the shortfall, by
 * ownership share. Returns [first person, second person].
 */
export function settle(net: number, backA: number, backB: number, shareA: number): [number, number] {
  const rest = net - backA - backB;
  const a = backA + (rest * shareA) / 100;
  return [Math.round(a), Math.round(net - a)];
}

/** A round, believable figure for the worked example: what is left after a sale a little above the price. */
export function exampleNet(t: Terms): number | undefined {
  const equity = t.equityA + t.equityB;
  if (!equity || !t.price) return undefined;
  const gain = Math.round((t.price * 0.1) / 50_000) * 50_000 || 100_000;
  return equity + gain;
}
