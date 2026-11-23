/**
 * The cohabitation agreement ("samboeravtale") for a home two people bought
 * together. Everything here is what the couple answered in the agreement's
 * own questions; the rest (names, equity, split, the home's numbers) is read
 * from Finances and the saved listing when the questions open. Stored under
 * the `agreement` key in browser.storage.local, never sent anywhere.
 */

export type Tenure = 'selveier' | 'andel' | 'aksje' | 'obligasjon';

/** The home the agreement is about. A copy, so it stays put if the listing changes or is removed. */
export interface AgreementHome {
  /** finnkode, when the home came from Finn. */
  id?: string;
  source: 'saved' | 'link' | 'manual';
  address: string;
  postalCode: string;
  city: string;
  tenure: Tenure;
  askingPrice?: number;
  salesCosts?: number;
  sharedDebt?: number;
}

export interface FamilyHelp {
  kind: 'none' | 'gift' | 'loan';
  amount?: number;
  /** Who gave or lent it, in the couple's own words ("mamma og pappa"). */
  from: string;
}

export interface AgreementDraft {
  home?: AgreementHome;
  /** Birth dates as typed (dd.mm.åååå). */
  bornA: string;
  bornB: string;
  children: 'none' | 'yes' | 'expecting';
  /** What they actually paid. Blank = the asking price (or the user's own bid) from the listing. */
  price?: number;
  salesCosts?: number;
  sharedDebt?: number;
  /** Takeover date, yyyy-mm-dd. */
  takeover: string;
  /** Selveier: gårdsnummer, bruksnummer, seksjonsnummer (flats in a sameie only), kommune. Andel/aksje: company, number, org.nr. */
  gnr: string;
  bnr: string;
  snr: string;
  kommune: string;
  company: string;
  shareNo: string;
  orgNo: string;
  equityA?: number;
  equityB?: number;
  helpA: FamilyHelp;
  helpB: FamilyHelp;
  loan?: number;
  bank: string;
  loanHolder: 'both' | 'a' | 'b';
  /** First person's ownership share, percent. Blank = Finances' share. */
  ownershipPct?: number;
  /** When equity and ownership don't match: each gets their equity back before the rest is split. */
  equityFirst: boolean;
  /** Equity paid back first follows the consumer price index (KPI) instead of the same kroner. */
  inflation: boolean;
  /** How the running costs are shared. Blank = as in Finances. */
  payMode?: 'own' | 'equal' | 'other';
  /** First person's part of the running costs with payMode 'other', percent. */
  payPct?: number;
  /** Who may take the home over if both want it after a breakup. */
  stays: 'lots' | 'a' | 'b';
  /** Months to settle and refinance a takeover before the home is sold. */
  months: number;
  /** Language of the document. Blank = the app's language. */
  lang?: 'nb' | 'en';
}

export const EMPTY_DRAFT: AgreementDraft = {
  bornA: '',
  bornB: '',
  children: 'none',
  takeover: '',
  gnr: '',
  bnr: '',
  snr: '',
  kommune: '',
  company: '',
  shareNo: '',
  orgNo: '',
  helpA: { kind: 'none', from: '' },
  helpB: { kind: 'none', from: '' },
  bank: '',
  loanHolder: 'both',
  equityFirst: true,
  inflation: false,
  stays: 'lots',
  months: 3,
};
