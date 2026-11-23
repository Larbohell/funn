/**
 * The words of the agreement, in Norwegian and English, written for Funn from
 * the law (husstandsfellesskapsloven, arveloven, sameieloven) and not taken
 * from anyone's template. The document is a list of blocks that both the
 * preview on screen and the PDF draw, so what you read is what you print.
 *
 * Plain first-person ("vi") wording on purpose: the couple should be able to
 * read every sentence and recognise what they agreed. Anything not answered
 * becomes a line to fill in by hand rather than a guess.
 */
import { exampleNet, isCompany, settle, type Terms } from './model';

export type Lang = 'nb' | 'en';

/** A piece of running text: plain, bold, or a line to write on by hand. */
export type Run = string | { b: string } | { blank: number };

/** The step in the questions each part comes from, so the preview can point at it and offer to change it. */
export type Part = 'people' | 'home' | 'register' | 'equity' | 'loan' | 'shares' | 'costs' | 'breakup';

export type Block =
  | { t: 'title'; text: string; sub?: Run[] }
  | { t: 'h'; text: string; part?: Part }
  | { t: 'p'; runs: Run[]; part?: Part; quiet?: boolean }
  | { t: 'list'; items: Run[][]; part?: Part; bullets?: boolean }
  | { t: 'table'; head: string[]; widths: number[]; rows: Run[][][]; align?: ('l' | 'r')[]; empty?: number; part?: Part }
  | { t: 'sign'; names: [string, string] };

export interface AgreementDoc {
  lang: Lang;
  title: string;
  /** "Before you sign": a page for the couple, not part of the agreement. */
  guide: Block[];
  body: Block[];
  appendix: Block[];
  pageLabel: (n: number, of: number) => string;
  initials: string;
  guideNote: string;
  filename: string;
}

// ---------- formatting in the document's language ----------

const NBSP = ' ';

function groups(n: number, sep: string): string {
  const s = String(Math.round(Math.abs(n)));
  return (n < 0 ? '−' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

export function money(n: number, lang: Lang): string {
  return lang === 'nb' ? `${groups(n, NBSP)}${NBSP}kr` : `NOK${NBSP}${groups(n, ',')}`;
}

const pctText = (n: number, lang: Lang) => (lang === 'nb' ? `${n}${NBSP}%` : `${n}%`);

const MONTHS = {
  nb: ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

export function longDate(iso: string, lang: Lang): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined;
  return lang === 'nb' ? `${d}. ${MONTHS.nb[mo - 1]} ${y}` : `${d} ${MONTHS.en[mo - 1]} ${y}`;
}

/** Possessive: "Karis", "Lars’" / "Kari’s", "Lars’s". */
export function gen(name: string, lang: Lang): string {
  if (lang === 'en') return `${name}’s`;
  return /[sxz]$/i.test(name) ? `${name}’` : `${name}s`;
}

const NUMBER_WORDS = {
  nb: ['null', 'én', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti', 'elleve', 'tolv'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],
};
const numWord = (n: number, lang: Lang) => NUMBER_WORDS[lang][n] ?? String(n);

// ---------- the document ----------

export function agreementDoc(t: Terms, lang: Lang): AgreementDoc {
  const w = (nb: string, en: string) => (lang === 'nb' ? nb : en);
  const kr = (n: number) => money(n, lang);
  const p = (n: number) => pctText(n, lang);
  const line = (n = 14): Run => ({ blank: n });
  const val = (v: string | undefined, n = 14): Run => (v ? v : line(n));
  const krOr = (v: number | undefined, n = 10): Run => (v != null && v > 0 ? kr(v) : line(n));

  const A = t.a || w('Part 1', 'Party 1');
  const B = t.b || w('Part 2', 'Party 2');
  const shareB = 100 - t.shareA;
  const payB = 100 - t.payA;
  const equity = t.equityA + t.equityB;
  const company = isCompany(t.tenure);
  const addressLine = t.home ? [t.home.address, [t.home.postalCode, t.home.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '';
  const kids = t.children !== 'none';

  // ---------- parties ----------
  const body: Block[] = [];
  body.push({
    t: 'title',
    text: w('Samboeravtale', 'Cohabitation agreement'),
    sub: [w('om felles bolig i ', 'on our shared home at '), val(addressLine, 30)],
  });
  body.push({ t: 'p', part: 'people', runs: [w('Denne avtalen er inngått mellom', 'This agreement is made between')] });
  body.push({
    t: 'table',
    part: 'people',
    head: [w('Navn', 'Name'), w('Født', 'Date of birth')],
    widths: [0.62, 0.38],
    rows: [
      [[val(t.a, 24)], [val(t.bornA, 10)]],
      [[val(t.b, 24)], [val(t.bornB, 10)]],
    ],
  });
  body.push({
    t: 'p',
    part: 'people',
    runs: [
      w(
        'Vi er samboere og eier boligen nedenfor sammen. Avtalen sier hvem som eier hva, hva hver av oss har betalt, hvordan vi deler utgiftene, og hva som skjer hvis vi selger, går fra hverandre eller en av oss dør. Den gjelder bare boligen, ikke innbo eller annet vi eier.',
        'We live together as a couple and own the home below together. This agreement sets out who owns what, what each of us has paid, how we share the costs, and what happens if we sell, separate or one of us dies. It covers the home only, not furniture or anything else we own.',
      ),
    ],
  });

  // ---------- § 1 the home ----------
  body.push({ t: 'h', part: 'home', text: w('§ 1  Boligen', '§ 1  The home') });
  const homeRows: Run[][][] = [[[w('Adresse', 'Address')], [val(addressLine, 30)]]];
  if (company) {
    const co = t.tenure === 'andel' ? w('Borettslag', 'Housing cooperative') : t.tenure === 'aksje' ? w('Boligaksjeselskap', 'Housing company') : w('Selskap', 'Company');
    homeRows.push([[co], [val(t.company, 24)]]);
    homeRows.push([[t.tenure === 'andel' ? w('Andelsnummer', 'Share number') : t.tenure === 'aksje' ? w('Aksjenummer', 'Share number') : w('Obligasjonsnummer', 'Bond number')], [val(t.shareNo, 10)]]);
    homeRows.push([[w('Organisasjonsnummer', 'Organisation number')], [val(t.orgNo, 12)]]);
  } else {
    homeRows.push([[w('Gårdsnummer (gnr.)', 'Land number (gnr.)')], [val(t.gnr, 6)]]);
    homeRows.push([[w('Bruksnummer (bnr.)', 'Title number (bnr.)')], [val(t.bnr, 6)]]);
    // A house has no section number; a flat in a sameie has one. When the
    // numbers are left to fill in by hand, the line is there for those who need it.
    if (t.snr || !t.gnr) homeRows.push([[w(t.snr ? 'Seksjonsnummer (snr.)' : 'Seksjonsnummer (snr.), hvis boligen har det', t.snr ? 'Section number (snr.)' : 'Section number (snr.), if the home has one')], [val(t.snr, 6)]]);
    homeRows.push([[w('Kommune', 'Municipality')], [val(t.kommune, 16)]]);
  }
  homeRows.push([[w('Kjøpesum', 'Purchase price')], [krOr(t.price)]]);
  homeRows.push([[w('Omkostninger', 'Purchase costs')], [krOr(t.salesCosts)]]);
  if (company) homeRows.push([[w('Boligens andel av fellesgjelden', 'The home’s share of the common debt')], [krOr(t.sharedDebt)]]);
  homeRows.push([[w('Overtatt', 'Taken over')], [val(longDate(t.takeover, lang), 14)]]);
  body.push({ t: 'table', part: 'home', head: [], widths: [0.42, 0.58], rows: homeRows });
  body.push({
    t: 'p',
    part: 'home',
    quiet: true,
    runs: [
      company
        ? w(
            'Omkostningene er det vi betalte i tillegg til kjøpesummen, som gebyrer og eierskifte. Fellesgjelden er selskapets lån, som vi betaler vår del av gjennom felleskostnadene.',
            'The purchase costs are what we paid on top of the price, such as fees. The common debt is the company’s loan, which we pay our part of through the monthly common costs.',
          )
        : w(
            'Omkostningene er det vi betalte i tillegg til kjøpesummen, som dokumentavgift og tinglysing.',
            'The purchase costs are what we paid on top of the price, such as stamp duty and registration fees.',
          ),
    ],
  });

  // ---------- § 2 ownership ----------
  body.push({ t: 'h', part: 'shares', text: w('§ 2  Hvem eier hva', '§ 2  Who owns what') });
  body.push({
    t: 'p',
    part: 'shares',
    runs: [
      { b: A },
      w(` eier ${p(t.shareA)} og `, ` owns ${p(t.shareA)} and `),
      { b: B },
      w(` eier ${p(shareB)} av boligen.`, ` owns ${p(shareB)} of the home.`),
      t.mismatch || t.equityShareA == null ? '' : w(' Det svarer til egenkapitalen hver av oss la inn (§ 3).', ' This matches the equity each of us put in (§ 3).'),
    ],
  });
  body.push({
    t: 'p',
    part: 'shares',
    runs: [
      t.tenure === 'aksje'
        ? w('Vi sørger for at eierandelene står slik i aksjeeierboken.', 'We will make sure the shares are recorded this way in the register of shareholders.')
        : t.tenure === 'obligasjon'
          ? w('Vi sørger for at eierandelene står slik hos selskapet.', 'We will make sure the shares are recorded this way with the company.')
          : w('Vi sørger for at eierandelene står slik i grunnboken.', 'We will make sure the shares are recorded this way in the land register (grunnboken).'),
    ],
  });

  // ---------- § 3 equity ----------
  body.push({ t: 'h', part: 'equity', text: w('§ 3  Egenkapitalen vi la inn', '§ 3  The equity we put in') });
  body.push({
    t: 'p',
    part: 'equity',
    runs: [
      w(
        'Egenkapital er det hver av oss betalte selv til kjøpesummen og omkostningene, utenom lånet i § 4.',
        'Equity is what each of us paid ourselves towards the price and the purchase costs, apart from the loan in § 4.',
      ),
    ],
  });
  body.push({
    t: 'table',
    part: 'equity',
    head: [w('Hvem', 'Who'), w('Egenkapital', 'Equity')],
    widths: [0.62, 0.38],
    align: ['l', 'r'],
    rows: [
      [[A], [krOr(t.equityA)]],
      [[B], [krOr(t.equityB)]],
      [[{ b: w('Til sammen', 'Total') }], [equity ? { b: kr(equity) } : line(10)]],
    ],
  });
  for (const [who, other, help] of [
    [A, B, t.helpA],
    [B, A, t.helpB],
  ] as const) {
    if (help.kind === 'none' || !help.amount) continue;
    const from = help.from.trim();
    if (help.kind === 'gift')
      body.push({
        t: 'p',
        part: 'equity',
        runs: [
          w(`Av dette er ${kr(help.amount)} en gave til `, `Of this, ${kr(help.amount)} is a gift to `),
          { b: who },
          w(' fra ', ' from '),
          val(from, 16),
          w(`. Gaven regnes som ${gen(who, lang)} egenkapital.`, `. The gift counts as ${gen(who, lang)} equity.`),
        ],
      });
    else
      body.push({
        t: 'p',
        part: 'equity',
        runs: [
          { b: who },
          w(` har lånt ${kr(help.amount)} av `, ` has borrowed ${kr(help.amount)} from `),
          val(from, 16),
          w(
            ` til egenkapitalen. Det lånet er ${gen(who, lang)} egen gjeld, og ${other} har ikke ansvar for det. Pengene regnes likevel som ${gen(who, lang)} egenkapital.`,
            ` towards the equity. That loan is ${gen(who, lang)} own debt, and ${other} is not responsible for it. The money still counts as ${gen(who, lang)} equity.`,
          ),
        ],
      });
  }

  // ---------- § 4 the loan ----------
  body.push({ t: 'h', part: 'loan', text: w('§ 4  Lånet', '§ 4  The loan') });
  const loanRuns: Run[] = [w('Resten er betalt med et lån på ', 'The rest was paid with a loan of '), krOr(t.loan), w(' i ', ' from '), val(t.bank, 16), '. '];
  if (t.loanHolder === 'both')
    loanRuns.push(
      w(
        'Vi står begge som låntakere. Overfor banken er hver av oss ansvarlig for hele lånet, uansett hva vi har avtalt mellom oss.',
        'We are both borrowers. Towards the bank, each of us is liable for the whole loan, whatever we have agreed between ourselves.',
      ),
    );
  else {
    const holder = t.loanHolder === 'a' ? A : B;
    loanRuns.push(
      w('Lånet står i navnet til ', 'The loan is in the name of '),
      { b: holder },
      w('. Mellom oss to er det likevel felles gjeld.', '. Between the two of us it is still shared debt.'),
    );
  }
  body.push({ t: 'p', part: 'loan', runs: loanRuns });
  body.push({
    t: 'p',
    part: 'loan',
    runs: [w('Når boligen selges eller en av oss overtar, trekkes det som er igjen av lånet fra før vi deler (§ 6).', 'When the home is sold or one of us takes it over, what is left of the loan is deducted before we share (§ 6).')],
  });

  // ---------- § 5 running costs ----------
  body.push({ t: 'h', part: 'costs', text: w('§ 5  Utgiftene mens vi bor sammen', '§ 5  Costs while we live together') });
  const split =
    t.payA === 50
      ? w('likt, halvparten hver', 'equally, half each')
      : w(`slik: ${A} ${p(t.payA)} og ${B} ${p(payB)}`, `as follows: ${A} ${p(t.payA)} and ${B} ${p(payB)}`);
  body.push({
    t: 'p',
    part: 'costs',
    runs: [
      company
        ? w(`Renter og avdrag på lånet, felleskostnader, forsikring og vanlig vedlikehold deler vi ${split}.`, `Interest and repayments on the loan, common costs, insurance and normal upkeep we share ${split}.`)
        : w(
            `Renter og avdrag på lånet, kommunale avgifter, eiendomsskatt, eventuelle felleskostnader, forsikring og vanlig vedlikehold deler vi ${split}.`,
            `Interest and repayments on the loan, municipal charges, property tax, any common costs, insurance and normal upkeep we share ${split}.`,
          ),
      w(
        ' Hvordan vi deler disse utgiftene, også avdragene, endrer ikke eierandelene og gir ingen rett til å få noe tilbake, selv om en av oss i perioder betaler mer.',
        ' How we share these costs, repayments included, does not change the ownership shares and gives no right to get anything back, even if one of us pays more for a while.',
      ),
    ],
  });
  body.push({
    t: 'p',
    part: 'costs',
    runs: [
      w(
        'Betaler en av oss noe ekstra som øker verdien av boligen eller gjør lånet mindre, for eksempel oppussing eller ekstra nedbetaling, skriver vi det i vedlegget «Senere innskudd», og begge signerer. Den som betalte, får slike innskudd tilbake når vi deler (§ 6). Det som ikke står i vedlegget, regnes som en del av de vanlige utgiftene.',
        'If one of us pays something extra that raises the value of the home or makes the loan smaller, such as renovation or an extra repayment, we write it in the appendix “Later contributions” and both sign. Whoever paid gets such contributions back when we share (§ 6). Anything not in the appendix counts as part of the normal costs.',
      ),
    ],
  });

  // ---------- § 6 sharing the value ----------
  body.push({ t: 'h', part: 'shares', text: w('§ 6  Slik deler vi verdien', '§ 6  How we share the value') });
  body.push({
    t: 'p',
    part: 'shares',
    runs: [
      w('Selger vi boligen, deler vi salgssummen minus det som er igjen av lånet og kostnadene ved salget. ', 'If we sell the home, we share the sale price minus what is left of the loan and the costs of the sale. '),
      w('Overtar en av oss, deler vi markedsverdien (§ 7) minus det som er igjen av lånet.', 'If one of us takes it over, we share the market value (§ 7) minus what is left of the loan.'),
      company
        ? w(' Salgssummen og markedsverdien regnes uten boligens andel av fellesgjelden.', ' The sale price and market value are counted without the home’s share of the common debt.')
        : '',
      w(' Det som da er igjen, deles slik:', ' What is then left is shared like this:'),
    ],
  });
  const order: Run[][] = [[w('Den som har gjort innskudd etter vedlegget «Senere innskudd», får dem tilbake først.', 'Whoever has made contributions under the appendix “Later contributions” gets them back first.')]];
  if (t.equityFirst)
    order.push([w('Deretter får hver av oss tilbake egenkapitalen fra § 3: ', 'Then each of us gets back the equity from § 3: '), `${A} ${kr(t.equityA)}`, w(' og ', ' and '), `${B} ${kr(t.equityB)}.`]);
  order.push([w(`Resten deles etter eierandelene i § 2: ${A} ${p(t.shareA)} og ${B} ${p(shareB)}.`, `The rest is shared by the ownership shares in § 2: ${A} ${p(t.shareA)} and ${B} ${p(shareB)}.`)]);
  body.push({ t: 'list', part: 'shares', items: order });
  body.push({
    t: 'p',
    part: 'shares',
    runs: [
      t.equityFirst
        ? w(
            'Er det for lite til å betale tilbake alt i punkt 1 og 2, eller for lite til å betale lånet, deler vi det som mangler etter eierandelene. Det kan bety at en av oss må betale den andre. ' +
              (t.inflation
                ? 'Egenkapitalen i punkt 2 justeres opp eller ned etter endringen i konsumprisindeksen (KPI) fra Statistisk sentralbyrå, fra måneden vi overtok boligen til den siste måneden som er publisert når vi gjør opp. Senere innskudd betales tilbake i kroner. Ingen beløp får rente, utenom forsinkelsesrente etter § 7.'
                : 'Beløpene betales tilbake i kroner, uten prisjustering og uten rente, utenom forsinkelsesrente etter § 7.'),
            'If there is too little to pay back everything in points 1 and 2, or too little to pay off the loan, we share the shortfall by the ownership shares. That can mean one of us has to pay the other. ' +
              (t.inflation
                ? 'The equity in point 2 is adjusted up or down by the change in the consumer price index (KPI) from Statistics Norway, from the month we took over the home to the latest month published when we settle. Later contributions are paid back in kroner. No amount earns interest, apart from late-payment interest under § 7.'
                : 'Amounts are paid back in kroner, without adjustment for inflation and without interest, apart from late-payment interest under § 7.'),
          )
        : w(
            'Er det for lite til å betale tilbake alt i punkt 1, eller for lite til å betale lånet, deler vi det som mangler etter eierandelene. Det kan bety at en av oss må betale den andre. Beløpene betales tilbake i kroner, uten prisjustering og uten rente, utenom forsinkelsesrente etter § 7.',
            'If there is too little to pay back everything in point 1, or too little to pay off the loan, we share the shortfall by the ownership shares. That can mean one of us has to pay the other. Amounts are paid back in kroner, without adjustment for inflation and without interest, apart from late-payment interest under § 7.',
          ),
    ],
  });
  if (t.mismatch && !t.equityFirst && t.equityShareA != null) {
    const more = t.equityShareA > t.shareA ? A : B;
    body.push({
      t: 'p',
      part: 'shares',
      runs: [
        { b: more },
        w(
          ' la inn mer egenkapital enn eierandelen tilsier. Vi er enige om at forskjellen ikke skal betales tilbake, og at alt deles etter eierandelene.',
          ' put in more equity than the ownership share reflects. We agree that the difference will not be paid back, and that everything is shared by the ownership shares.',
        ),
      ],
    });
  }
  const net = t.equityFirst ? exampleNet(t) : undefined;
  if (net != null) {
    const [ea, eb] = settle(net, t.equityA, t.equityB, t.shareA);
    const rest = net - equity;
    body.push({
      t: 'p',
      part: 'shares',
      quiet: true,
      runs: [
        w(
          `Eksempel${t.inflation ? ', uten prisstigning' : ''}: Er det ${kr(net)} igjen, og ingen har gjort senere innskudd, får ${A} først ${kr(t.equityA)} og ${B} ${kr(t.equityB)}. De ${kr(rest)} som er igjen, deles etter eierandelene. ${A} får da ${kr(ea)} i alt, og ${B} ${kr(eb)}.`,
          `Example${t.inflation ? ', leaving out inflation' : ''}: if ${kr(net)} is left and nobody has made later contributions, ${A} first gets ${kr(t.equityA)} and ${B} ${kr(t.equityB)}. The remaining ${kr(rest)} is shared by the ownership shares, so ${A} gets ${kr(ea)} in all and ${B} ${kr(eb)}.`,
        ),
      ],
    });
  }

  // ---------- § 7 breakup ----------
  body.push({ t: 'h', part: 'breakup', text: w('§ 7  Hvis vi går fra hverandre', '§ 7  If we separate') });
  const stays =
    t.stays === 'lots'
      ? w('Vil vi begge overta, og blir vi ikke enige, trekker vi lodd.', 'If we both want to take it over and cannot agree, we draw lots.')
      : w(`Vil vi begge overta, har ${t.stays === 'a' ? A : B} første rett.`, `If we both want to take it over, ${t.stays === 'a' ? A : B} has the first right.`);
  const months = numWord(t.months, lang);
  const breakup: Run[][] = [
    [
      w(
        'Hver av oss kan kreve at vi slutter å eie boligen sammen. Den som vil overta den andres del, har rett til det, og må si fra innen en måned etter at kravet ble satt fram. Vil ingen av oss overta, selger vi. ',
        'Either of us can ask that we stop owning the home together. Whoever wants to take over the other’s part has the right to do so, and must say so within one month after the request was made. If neither of us wants to take it over, we sell. ',
      ),
      stays,
    ],
    [
      w(
        'Prisen er markedsverdien. Vi velger sammen en uavhengig takstmann eller eiendomsmegler som setter den. Blir vi ikke enige om hvem, henter hver av oss en verdivurdering fra en uavhengig takstmann eller eiendomsmegler, og vi bruker gjennomsnittet. Kostnaden deler vi likt.',
        'The price is the market value. We choose an independent valuer or estate agent together to set it. If we cannot agree on whom, each of us gets a valuation from an independent valuer or estate agent, and we use the average. We share the cost equally.',
      ),
    ],
    [
      w(
        'Den som overtar, betaler den andre det den andre skal ha etter § 6, uten fradrag for meglerkostnader, siden boligen ikke selges. Den som overtar, betaler selv kostnadene ved å overta, som tinglysing. Er den andre også låntaker, må den som overtar sørge for at banken løser den andre fra lånet senest når oppgjøret skjer.',
        'Whoever takes over pays the other what the other is due under § 6, with no deduction for estate agent costs, since the home is not sold. Whoever takes over pays the costs of taking over, such as registration fees. If the other is also a borrower, whoever takes over must have the bank release the other from the loan, at the latest when the payment is made.',
      ),
      t.tenure === 'andel' ? w(' Overtakelsen kan trenge godkjenning fra borettslaget.', ' The takeover may need the housing cooperative’s approval.') : '',
      t.tenure === 'aksje' ? w(' Overtakelsen kan trenge godkjenning fra selskapet.', ' The takeover may need the company’s approval.') : '',
    ],
    [
      w(
        `Oppgjøret skal være betalt senest ${months} måneder etter at markedsverdien er satt. Betales det senere, betaler den som overtar forsinkelsesrente etter forsinkelsesrenteloven fra fristen til beløpet er betalt. Er oppgjøret ikke betalt innen fristen, kan den andre kreve at vi selger boligen gjennom en eiendomsmegler, og da faller retten til å overta bort. Vi samarbeider om salget, og ingen av oss skal uten god grunn hindre det.`,
        `The payment must be made no later than ${months} months after the market value was set. If it is paid later, whoever takes over pays late-payment interest under the Late Payment Interest Act (forsinkelsesrenteloven) from the deadline until the amount is paid. If the payment has not been made by the deadline, the other can require that we sell the home through an estate agent, and the right to take over then lapses. We work together on the sale, and neither of us may stand in its way without good reason.`,
      ),
    ],
    [
      company
        ? w(
            'Til boligen er overtatt eller solgt, betaler vi renter og avdrag som før (§ 5). Bor bare én av oss der, betaler den som bor der felleskostnadene, strøm og andre utgifter til bruken alene.',
            'Until the home is taken over or sold, we pay interest and repayments as before (§ 5). If only one of us lives there, that person alone pays the common costs, electricity and other costs of living there.',
          )
        : w(
            'Til boligen er overtatt eller solgt, betaler vi renter og avdrag som før (§ 5). Bor bare én av oss der, betaler den som bor der strøm og andre utgifter til bruken alene.',
            'Until the home is taken over or sold, we pay interest and repayments as before (§ 5). If only one of us lives there, that person alone pays the electricity and other costs of living there.',
          ),
    ],
  ];
  body.push({ t: 'list', part: 'breakup', items: breakup });

  // ---------- § 8 death ----------
  body.push({ t: 'h', part: 'people', text: w('§ 8  Hvis en av oss dør', '§ 8  If one of us dies') });
  body.push({
    t: 'p',
    part: 'people',
    runs: [
      w(
        'Dør en av oss, gjelder eierandelene og reglene for deling i § 6 også mellom den som lever videre og arvingene til den som døde.',
        'If one of us dies, the ownership shares and the rules for sharing in § 6 also apply between the one who lives on and the heirs of the one who died.',
      ),
      w(
        ' Den som lever videre, har rett til å overta den andres del til markedsverdi etter reglene i § 7.',
        ' The one who lives on has the right to take over the other’s part at market value under the rules in § 7.',
      ),
    ],
  });
  body.push({
    t: 'p',
    part: 'people',
    runs: kids
      ? [
          w(
            `Vi ${t.children === 'yes' ? 'har barn sammen' : 'venter barn sammen'}. Etter arveloven har den av oss som lever lengst, da rett til å arve opptil fire ganger folketrygdens grunnbeløp (4 G), og rett til å sitte i uskifte med den andres del av den felles boligen og innboet (arveloven §§ 12 og 32). Har den som døde, barn fra et tidligere forhold, må de samtykke til uskifte. Utover dette arver vi ikke hverandre uten testament.`,
            `We ${t.children === 'yes' ? 'have children together' : 'are expecting a child together'}. Under the Norwegian Inheritance Act, the one of us who lives longer then has a right to inherit up to four times the National Insurance basic amount (4 G), and a right to keep the other’s part of the shared home and contents in undivided possession (uskifte) (Inheritance Act §§ 12 and 32). If the one who died has children from an earlier relationship, they must agree to undivided possession. Beyond that, we do not inherit from each other without a will.`,
          ),
        ]
      : [
          w(
            'Vi vet at samboere uten felles barn ikke arver hverandre etter loven.',
            'We know that cohabitants without children together do not inherit from each other by law.',
          ),
        ],
  });
  body.push({
    t: 'p',
    part: 'people',
    runs: [
      w(
        'Har vi bodd sammen i minst to år eller har barn sammen, kan den som lever lengst ha rett til å overta den andres del av boligen når særlige grunner taler for det (husstandsfellesskapsloven § 2). ',
        'If we have lived together for at least two years or have children together, the one who lives longer may have the right to take over the other’s part of the home when there are special reasons for it (the Joint Household Act, § 2). ',
      ),
      w(
        'Vil vi sikre hverandre bedre, må hver av oss skrive testament. Et testament har egne krav, blant annet at det signeres med to vitner til stede (arveloven § 42). Har en av oss barn, kan et testament ikke ta fra dem pliktdelsarven (arveloven § 50). Denne avtalen er ikke et testament.',
        'If we want to provide better for each other, each of us must make a will. A will has its own requirements, among them that it is signed with two witnesses present (Inheritance Act § 42). If one of us has children, a will cannot take away their compulsory share of the inheritance (pliktdelsarv) (Inheritance Act § 50). This agreement is not a will.',
      ),
    ],
  });

  // ---------- § 9 marriage ----------
  body.push({ t: 'h', text: w('§ 9  Hvis vi gifter oss', '§ 9  If we marry') });
  body.push({
    t: 'p',
    runs: [
      w(
        'Gifter vi oss, gjelder ekteskapsloven, og den kan gi en annen deling enn denne avtalen. Avtalen viser likevel hva hver av oss eide og la inn i boligen før vi giftet oss, og det kan ha betydning for skjevdeling (ekteskapsloven § 59). Vil vi at noe skal være særeie, må vi skrive en ektepakt.',
        'If we marry, the Marriage Act applies, and it can lead to a different division than this agreement. The agreement still shows what each of us owned and put into the home before we married, which can matter for keeping those values out of the division (skjevdeling, Marriage Act § 59). If we want anything to be separate property, we must make a marriage settlement (ektepakt).',
      ),
    ],
  });

  // ---------- § 10 changes, disagreement ----------
  body.push({ t: 'h', text: w('§ 10  Endringer og uenighet', '§ 10  Changes and disagreement') });
  body.push({
    t: 'p',
    runs: [
      w('Endringer i avtalen gjelder bare når de er skrevet ned, datert og signert av oss begge. ', 'Changes to this agreement only apply when they are written down, dated and signed by both of us. '),
      w(
        'Blir vi uenige om hva avtalen betyr, prøver vi først å bli enige selv, gjerne med hjelp fra en nøytral person. Ellers kan hver av oss bringe saken inn for domstolene.',
        'If we disagree on what the agreement means, we first try to agree ourselves, preferably with help from a neutral person. Otherwise either of us can take the matter to the courts.',
      ),
    ],
  });

  // ---------- signatures ----------
  body.push({ t: 'h', text: w('§ 11  Signatur', '§ 11  Signatures') });
  body.push({ t: 'p', runs: [w('Avtalen er skrevet i to like eksemplarer, og vi har hvert vårt.', 'This agreement is made in two identical copies, and we keep one each.')] });
  body.push({ t: 'sign', names: [t.a, t.b] });

  // ---------- appendix ----------
  const appendix: Block[] = [
    { t: 'title', text: w('Vedlegg: Senere innskudd', 'Appendix: Later contributions'), sub: [w('til samboeravtalen om ', 'to the cohabitation agreement on '), val(addressLine, 30)] },
    {
      t: 'p',
      runs: [
        w(
          'Her skriver vi ned det en av oss betaler ekstra inn i boligen etter at vi kjøpte den, som oppussing eller ekstra nedbetaling på lånet (§ 5). Hver linje signeres av oss begge.',
          'Here we write down anything one of us pays extra into the home after we bought it, such as renovation or an extra repayment on the loan (§ 5). Both of us sign each line.',
        ),
      ],
    },
    {
      t: 'table',
      head: [w('Dato', 'Date'), w('Hva', 'What'), w('Betalt av', 'Paid by'), w('Beløp', 'Amount'), w('Signaturer', 'Signatures')],
      widths: [0.14, 0.3, 0.16, 0.14, 0.26],
      rows: [],
      empty: 12,
    },
  ];

  // ---------- before you sign ----------
  const guide: Block[] = [
    { t: 'title', text: w('Før dere signerer', 'Before you sign') },
    {
      t: 'p',
      runs: [
        w(
          'Dette er et utkast laget ut fra det dere fortalte Funn. Les hele avtalen sammen, og rett det som ikke stemmer. Tomme linjer fyller dere ut for hånd.',
          'This is a draft made from what you told Funn. Read the whole agreement together and correct anything that isn’t right. Fill in blank lines by hand.',
        ),
      ],
    },
    {
      t: 'p',
      runs: [
        w(
          'Funn gir ikke juridisk rådgivning, og utkastet er laget for et vanlig kjøp der dere kjøper boligen sammen. Snakk med en advokat hvis:',
          'Funn does not give legal advice, and the draft is made for an ordinary purchase where you buy the home together. Talk to a lawyer if:',
        ),
      ],
    },
    {
      t: 'list',
      bullets: true,
      items: [
        [w('en av dere eide boligen fra før, eller kjøper seg inn senere', 'one of you owned the home before, or buys in later')],
        [w('en av dere har barn fra et tidligere forhold', 'one of you has children from an earlier relationship')],
        [w('familien har gitt eller lånt penger med vilkår', 'family has given or lent money with conditions')],
        [w('dere eier annen eiendom eller har annen stor gjeld sammen', 'you own other property or have other large debts together')],
        [w('en av dere fortsatt er gift med noen andre', 'one of you is still married to someone else')],
      ],
    },
    {
      t: 'list',
      bullets: true,
      items: [
        [
          t.tenure === 'selveier'
            ? w('Sjekk at eierandelene i § 2 står likt i skjøtet og i grunnboken.', 'Check that the ownership shares in § 2 are the same in the deed and in the land register.')
            : t.tenure === 'andel'
              ? w('Sjekk at eierandelene i § 2 står likt i grunnboken for borettslaget.', 'Check that the ownership shares in § 2 are the same in the co-op’s land register.')
              : t.tenure === 'aksje'
                ? w('Sjekk at eierandelene i § 2 står likt i aksjeeierboken.', 'Check that the ownership shares in § 2 are the same in the register of shareholders.')
                : w('Sjekk at eierandelene i § 2 står likt hos selskapet.', 'Check that the ownership shares in § 2 are the same with the company.'),
        ],
        [
          w(
            'Har familien gitt penger, kan et gavebrev som sier hvem gaven er til, gjøre det enklere senere.',
            'If family gave you money, a gift letter saying who the gift is for can make things easier later.',
          ),
        ],
        [
          w(
            'Skriv ut to eksemplarer. Skriv initialene deres nederst på hver side, og signer og dater begge. Ta vare på hvert sitt.',
            'Print two copies. Write your initials at the bottom of each page, and sign and date both. Keep one each.',
          ),
        ],
        [
          w(
            'Lag en ny avtale hvis noe viktig endrer seg, for eksempel eierandelene. Ekstra innbetalinger skriver dere i vedlegget.',
            'Make a new agreement if something important changes, such as the ownership shares. Extra payments go in the appendix.',
          ),
        ],
      ],
    },
  ];

  const slug = (t.home?.address || 'bolig')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9æøå]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  return {
    lang,
    title: w('Samboeravtale', 'Cohabitation agreement'),
    guide,
    body,
    appendix,
    pageLabel: (n, of) => w(`Side ${n} av ${of}`, `Page ${n} of ${of}`),
    initials: w('Initialer', 'Initials'),
    guideNote: w('Denne siden er bare til dere og er ikke en del av avtalen.', 'This page is just for you and is not part of the agreement.'),
    filename: `${w('samboeravtale', 'cohabitation-agreement')}-${slug || 'bolig'}.pdf`,
  };
}

/** Lines left to fill in by hand, for the review step. */
export function countBlanks(doc: AgreementDoc): number {
  let n = 0;
  const runs = (rs: Run[]) => rs.forEach((r) => typeof r === 'object' && 'blank' in r && n++);
  for (const b of doc.body) {
    if (b.t === 'p') runs(b.runs);
    if (b.t === 'title' && b.sub) runs(b.sub);
    if (b.t === 'list') b.items.forEach(runs);
    if (b.t === 'table') b.rows.forEach((r) => r.forEach(runs));
  }
  return n;
}
