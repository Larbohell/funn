import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { EMPTY_DRAFT, type AgreementDraft } from '../src/lib/agreement/types';
import { settle, terms, tenureOf } from '../src/lib/agreement/model';
import { agreementDoc, countBlanks, gen, longDate, money } from '../src/lib/agreement/text';
import { agreementPdf, measure } from '../src/lib/agreement/pdf';
import type { OffersState, Settings } from '../src/lib/types';

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  together: true,
  myName: 'Kari',
  equity: 600_000,
  partner: { name: 'Lars', equity: 200_000, incomeMonthly: 0 },
  ownershipPct: 50,
  payBy: 'equal',
};
const offers: OffersState = { amount: 0, offers: [{ id: 'x', bank: 'DNB', ratePct: 5, years: 30, feeMonthly: 50, setupFee: 0 }], selected: 'x' };
const draft: AgreementDraft = {
  ...EMPTY_DRAFT,
  home: { source: 'saved', id: '123456789', address: 'Storgata 1', postalCode: '0182', city: 'Oslo', tenure: 'selveier', askingPrice: 4_000_000, salesCosts: 102_000 },
  bornA: '01.02.1990',
  bornB: '03.04.1991',
  takeover: '2027-03-01',
  helpA: { kind: 'gift', amount: 300_000, from: 'mamma og pappa' },
};

describe('agreement terms', () => {
  it('fills blanks from Finances, the offer and the home', () => {
    const t = terms(draft, settings, offers);
    expect(t.a).toBe('Kari');
    expect(t.b).toBe('Lars');
    expect(t.price).toBe(4_000_000);
    expect(t.loan).toBe(4_000_000 + 102_000 - 800_000);
    expect(t.bank).toBe('DNB');
    expect(t.equityShareA).toBe(75);
    expect(t.mismatch).toBe(true);
    expect(t.equityFirst).toBe(true);
    expect(t.payA).toBe(50);
  });

  it('does not take the user’s own estimate as a bank name', () => {
    const t = terms(draft, settings, { ...offers, offers: [{ ...offers.offers[0], bank: 'Mitt anslag' }] });
    expect(t.bank).toBe('');
  });

  it('sees no mismatch when ownership follows equity', () => {
    const t = terms({ ...draft, ownershipPct: 75 }, settings, offers);
    expect(t.mismatch).toBe(false);
    expect(t.equityFirst).toBe(false);
  });

  it('shares equity first, then the rest by ownership', () => {
    expect(settle(800_000, 600_000, 200_000, 50)).toEqual([600_000, 200_000]);
    expect(settle(1_000_000, 600_000, 200_000, 50)).toEqual([700_000, 300_000]);
    // A loss is shared by ownership too.
    expect(settle(600_000, 600_000, 200_000, 50)).toEqual([500_000, 100_000]);
    // With ownership following equity, equity-first changes nothing.
    expect(settle(1_000_000, 600_000, 200_000, 75)).toEqual([750_000, 250_000]);
  });

  it('reads Finn’s tenure labels', () => {
    expect(tenureOf('Eier (Selveier)')).toBe('selveier');
    expect(tenureOf('Andel')).toBe('andel');
    expect(tenureOf('Aksje')).toBe('aksje');
    expect(tenureOf(undefined)).toBe('selveier');
  });
});

describe('agreement text', () => {
  it('formats money, dates and names per language', () => {
    expect(money(1_250_000, 'nb')).toBe('1 250 000 kr');
    expect(money(1_250_000, 'en')).toBe('NOK 1,250,000');
    expect(longDate('2027-03-01', 'nb')).toBe('1. mars 2027');
    expect(longDate('2027-03-01', 'en')).toBe('1 March 2027');
    expect(gen('Kari', 'nb')).toBe('Karis');
    expect(gen('Lars', 'nb')).toBe('Lars’');
  });

  it('writes the agreement with the couple’s numbers', () => {
    const doc = agreementDoc(terms(draft, settings, offers), 'nb');
    const all = JSON.stringify(doc.body);
    expect(all).toContain('Storgata 1');
    expect(all).toContain('gave til ');
    expect(all).toContain('Deretter får hver av oss tilbake egenkapitalen');
    expect(all).not.toContain('undefined');
    expect(all).not.toContain('NaN');
    // gnr., bnr., snr. (if the home has one) and kommune were not answered: four lines to write on.
    expect(countBlanks(doc)).toBe(4);
  });

  it('words a co-op without land register numbers', () => {
    const t = terms({ ...draft, home: { ...draft.home!, tenure: 'andel', sharedDebt: 900_000 } }, settings, offers);
    const all = JSON.stringify(agreementDoc(t, 'nb').body);
    expect(all).toContain('Borettslag');
    expect(all).toContain('fellesgjelden');
    expect(all).not.toContain('Gnr.');
  });

  it('keeps both as owners: ownership stays between 1 and 99 percent', () => {
    expect(terms({ ...draft, ownershipPct: 100 }, settings, offers).shareA).toBe(99);
    expect(terms({ ...draft, ownershipPct: 0 }, settings, offers).shareA).toBe(1);
  });

  it('shares an underwater sale by ownership, so one may owe the other', () => {
    // Loan bigger than the sale: 100 000 short, equity 600 000 / 200 000, 50/50.
    expect(settle(-100_000, 600_000, 200_000, 50)).toEqual([150_000, -250_000]);
    const all = JSON.stringify(agreementDoc(terms(draft, settings, offers), 'nb').body);
    expect(all).toContain('for lite til å betale lånet');
    expect(all).toContain('en av oss må betale den andre');
  });

  it('words the legal points precisely (lovdata-checked)', () => {
    const kids = terms({ ...draft, children: 'yes' }, settings, offers);
    const nb = JSON.stringify(agreementDoc(kids, 'nb').body);
    // arveloven § 12: a fixed sum capped by the estate; § 32: uskifte with the deceased's part, særkullsbarn must agree.
    expect(nb).toContain('opptil fire ganger folketrygdens grunnbeløp');
    expect(nb).toContain('uskifte med den andres del');
    expect(nb).toContain('må de samtykke til uskifte');
    expect(nb).toContain('arveloven § 50');
    expect(nb).toContain('husstandsfellesskapsloven § 2');
    expect(nb).toContain('ekteskapsloven § 59');
    // Takeover: a real right, a deadline to claim it, survivor may take over too.
    expect(nb).toContain('har rett til det, og må si fra innen en måned');
    expect(nb).toContain('Den som lever videre, har rett til å overta');
    expect(nb).toContain('uten fradrag for meglerkostnader');
    expect(nb).toContain('også avdragene');
  });

  it('names the right register for each kind of ownership', () => {
    const doc = (tenure: 'selveier' | 'andel' | 'aksje' | 'obligasjon') =>
      JSON.stringify(agreementDoc(terms({ ...draft, home: { ...draft.home!, tenure } }, settings, offers), 'nb'));
    expect(doc('selveier')).toContain('i skjøtet og i grunnboken');
    expect(doc('andel')).toContain('grunnboken for borettslaget');
    expect(doc('aksje')).toContain('aksjeeierboken');
    expect(doc('obligasjon')).toContain('står slik hos selskapet');
    expect(doc('obligasjon')).not.toContain('grunnboken');
  });

  it('only asks to release the other from the loan if they are on it', () => {
    const en = JSON.stringify(agreementDoc(terms({ ...draft, loanHolder: 'a' }, settings, offers), 'en').body);
    expect(en).toContain('If the other is also a borrower');
  });

  it('has an English version with the same parts', () => {
    const t = terms(draft, settings, offers);
    const nb = agreementDoc(t, 'nb');
    const en = agreementDoc(t, 'en');
    expect(en.body.length).toBe(nb.body.length);
    expect(JSON.stringify(en.body)).toContain('Cohabitation agreement');
  });
});

describe('agreement PDF', () => {
  it('is a valid PDF that names the couple', () => {
    const t = terms(draft, settings, offers);
    for (const lang of ['nb', 'en'] as const) {
      const bytes = agreementPdf(agreementDoc(t, lang));
      const text = new TextDecoder('latin1').decode(bytes);
      expect(text.startsWith('%PDF-1.4')).toBe(true);
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
      expect(text).toContain('(Kari)');
      if (process.env.AGREEMENT_PDF) writeFileSync(`${process.env.AGREEMENT_PDF}-${lang}.pdf`, bytes);
    }
  });

  it('measures Norwegian letters with the font’s own widths', () => {
    expect(measure('æøå', 'R', 10)).toBeGreaterThan(10);
    expect(measure('A', 'R', 1000)).toBe(722);
  });
});

describe('late payment and inflation', () => {
  it('adds late-payment interest to a buy-out', () => {
    const all = JSON.stringify(agreementDoc(terms(draft, settings, offers), 'nb').body);
    expect(all).toContain('forsinkelsesrente etter forsinkelsesrenteloven');
    expect(all).toContain('senest tre måneder');
    // Late interest runs from the agreed deadline (forsinkelsesrenteloven § 2); a sale demand ends the right to take over.
    expect(all).toContain('fra fristen til beløpet er betalt');
    expect(all).toContain('da faller retten til å overta bort');
  });

  it('adjusts the equity by KPI only when asked, and only with equity first', () => {
    const plain = JSON.stringify(agreementDoc(terms(draft, settings, offers), 'nb').body);
    expect(plain).toContain('uten prisjustering og uten rente, utenom forsinkelsesrente etter § 7');
    expect(plain).not.toContain('konsumprisindeksen');
    const kpi = terms({ ...draft, inflation: true }, settings, offers);
    expect(kpi.inflation).toBe(true);
    const text = JSON.stringify(agreementDoc(kpi, 'nb').body);
    expect(text).toContain('konsumprisindeksen (KPI)');
    expect(text).toContain('Eksempel, uten prisstigning');
    // Deflation counts too, KPI for the settlement month is often not out yet, and late interest is the one exception.
    expect(text).toContain('justeres opp eller ned');
    expect(text).toContain('siste måneden som er publisert');
    expect(text).toContain('utenom forsinkelsesrente etter § 7');
    expect(JSON.stringify(agreementDoc(kpi, 'en').body)).toContain('consumer price index');
    // Ownership following equity: nothing is paid back first, so no KPI.
    expect(terms({ ...draft, inflation: true, ownershipPct: 75 }, settings, offers).inflation).toBe(false);
  });
});

