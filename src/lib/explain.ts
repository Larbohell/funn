/**
 * Plain-language notes behind the "Hva er dette?" links: what a money word
 * means, in two short sentences, and, where we can, what it means for the
 * user's own numbers. Kept apart from i18n.ts so the copy can be reviewed as
 * one piece. Facts follow Finanstilsynet's and Forbrukerrådet's consumer
 * pages and the lending rules in force from 31 Dec 2024 (utlånsforskriften).
 */
import { amount, kr } from './format';
import { getLocale } from './i18n';
import { annuityPayment } from './loan';

type Pair = readonly [nb: string, en: string];

const NOTES = {
  equity: [
    'Pengene du selv legger i kjøpet: sparepenger, BSU og det familien eventuelt gir deg. Banken vil at du har minst 10 % av prisen selv, og omkostningene kommer i tillegg. En gave teller som egenkapital, et lån fra familien teller som gjeld.',
    'The money you put into the purchase yourself: savings, BSU and anything family gives you. Banks want at least 10 % of the price from you, with purchase costs on top. A gift counts as equity; a loan from family counts as debt.',
  ],
  buyExtras: [
    'Det som koster å bo i en bolig du eier, men som ikke står i annonsen: strøm, innboforsikring, internett og litt til vedlikehold. Et anslag holder.',
    'What it costs to live in a home you own that the listing leaves out: power, contents insurance, internet and a little for upkeep. A rough figure is fine.',
  ],
  rentExtras: [
    'Strøm, internett og innboforsikring, når det ikke er med i husleien. Står det i annonsen hva leien dekker, ser du det i regnestykket.',
    'Power, internet and contents insurance when the rent doesn’t cover them. When the listing says what the rent includes, you’ll see it in the breakdown.',
  ],
  income: [
    'Det du får utbetalt hver måned, etter skatt. Vi bruker det bare til å vise hvor stor del av inntekten boligen tar.',
    'What you are paid each month, after tax. It is only used to show how much of your income the home would take.',
  ],
  loanAmount: [
    'Lånet tilbudene sammenlignes på. Vi foreslår et typisk lån blant boligene du følger, men du kan skrive inn ditt eget.',
    'The loan the offers are compared on. We suggest a typical loan among the homes you follow, but you can type your own.',
  ],
  nominalRate: [
    'Renten banken oppgir, per år. Den viser hva selve lånet koster, uten gebyrene.',
    'The interest rate the bank quotes, per year. It shows what the loan itself costs, without the fees.',
  ],
  effectiveRate: [
    'Renten med alle gebyrene regnet inn. Bruk den når du sammenligner tilbud: lavest effektiv rente er billigst.',
    'The rate with every fee counted in. Use it to compare offers: the lowest effective rate is the cheapest.',
  ],
  loanFee: [
    'Et fast gebyr banken tar hver gang du betaler på lånet, som regel hver måned.',
    'A fixed fee the bank charges each time you pay on the loan, usually every month.',
  ],
  setupFee: [
    'Et engangsgebyr banken tar når lånet opprettes. Det kommer på toppen av renten, så det er med i den effektive renten.',
    'A one-off fee the bank charges when the loan is set up. It comes on top of the interest, so it is part of the effective rate.',
  ],
  term: [
    'Hvor mange år du betaler ned lånet over. Lengre tid gir lavere beløp hver måned, men du betaler mer rente til sammen.',
    'How many years you pay the loan back over. A longer term lowers the monthly amount, but you pay more interest overall.',
  ],
  monthlyPayment: [
    'Renter, avdrag og termingebyr. Vi regner med like store innbetalinger hver måned (annuitetslån), som er det vanligste.',
    'Interest, repayment and the monthly fee. We assume equal payments every month (an annuity loan), the most common kind.',
  ],
  totalCredit: [
    'Alt lånet koster utover beløpet du låner: renter og gebyrer gjennom hele lånetiden.',
    'Everything the loan costs beyond the amount you borrow: interest and fees over the whole term.',
  ],
  expectedPrice: [
    'Prisantydningen er meglerens anslag. Mange boliger går over, så skriv gjerne inn det du tror du må by.',
    'The asking price is the agent’s estimate. Many homes sell above it, so type in what you think you’ll have to bid.',
  ],
  salesCosts: [
    'Utgifter ved kjøpet i tillegg til prisen. For selveierboliger er det mest dokumentavgift, 2,5 % av prisen. Andels- og aksjeboliger har ingen dokumentavgift, bare små gebyrer.',
    'Costs of buying on top of the price. For freehold homes it is mostly stamp duty (dokumentavgift), 2.5 % of the price. Co-op and share homes pay no stamp duty, only small fees.',
  ],
  sharedCost: [
    'Det du betaler til borettslaget eller sameiet hver måned. Det dekker ofte renter og avdrag på fellesgjelden, forsikring av bygget og drift.',
    'What you pay the housing co-op or owners’ association each month. It often covers interest and repayment on the shared debt, building insurance and running costs.',
  ],
  sharedDebt: [
    'Din del av borettslagets lån. Du betaler den ned gjennom felleskostnadene, og banken regner den som en del av prisen.',
    'Your share of the co-op’s loan. You pay it down through the monthly shared costs, and banks count it as part of the price.',
  ],
  municipal: [
    'Vann, avløp og renovasjon til kommunen, og eiendomsskatt der kommunen har det. Annonsen oppgir det ofte per år; her står det per måned.',
    'Water, sewage and waste charges, plus property tax where the municipality has it. Listings often give it per year; here it is per month.',
  ],
  loanPayment: [
    'Det du betaler banken hver måned: renter, og avdrag som betaler ned selve lånet.',
    'What you pay the bank each month: interest, and repayments that pay down the loan itself.',
  ],
  afterTax: [
    'Du får trekke fra 22 % av rentene på skatten. Tallet gjelder første måned; fradraget blir mindre etter hvert som lånet går ned.',
    'You can deduct 22 % of the interest from your tax. The figure is for the first month; the deduction shrinks as the loan goes down.',
  ],
  equityNeeded: [
    'Lånet kan være høyst 90 % av prisen, og fellesgjelden regnes med. Du trenger altså 10 % selv, pluss omkostningene.',
    'The loan can be at most 90 % of the price, shared debt included. So you need 10 % yourself, plus the purchase costs.',
  ],
  grossIncome: [
    'Lønn og annen fast inntekt i året, før skatt. Det står på lønnsslippen eller i skattemeldingen. Banken bruker dette tallet for å sette lånegrensen.',
    'Salary and other regular income per year, before tax. It’s on your payslip or tax return. Banks use this figure to set how much you can borrow.',
  ],
  otherDebt: [
    'Gjeld du har fra før: studielån, billån, forbrukslån, og hele rammen på kredittkort, også om du ikke bruker den. Banken trekker dette fra lånegrensen.',
    'Debt you already have: student loan, car loan, consumer loans, and the full limit on credit cards, even unused. Banks take this off how much you can borrow.',
  ],
  budget: [
    'Det høyeste du vil bruke på boligen hver måned, alt regnet med: lån, felleskostnader, kommunale avgifter og strøm. For leie: husleie og strøm. I søket på Finn får boliger som koster mer, månedskostnaden i rødt med hvor mye over de er.',
    'The most you want to spend on the home each month, all in: loan, shared costs, municipal fees and power. For renting: rent and power. In Finn’s search, homes that cost more get their monthly cost in red, with how much over they are.',
  ],
} satisfies Record<string, Pair>;

export type ExplainKey = keyof typeof NOTES;

export const pick = (p: Pair) => p[getLocale() === 'nb' ? 0 : 1];

export function explain(key: ExplainKey): string {
  return pick(NOTES[key]);
}

/** "Hva betyr det for deg": the same idea in the user's own numbers. */
export const why = {
  /** What 100 000 kr more equity takes off the monthly payment. */
  equity(ratePct: number | undefined, years: number | undefined): string | undefined {
    if (!ratePct || !years) return undefined;
    const less = Math.round(annuityPayment(100_000, ratePct, years));
    return pick([
      `Hver 100 000 kr mer i egenkapital gjør lånet like mye mindre, om lag ${kr(less)} mindre i måneden med lånetilbudet du bruker.`,
      `Every 100,000 kr more equity makes the loan that much smaller, about ${kr(less)} less a month with the loan offer you use.`,
    ]);
  },
  /** What 0.1 percentage point less interest is worth in the first year. */
  rate(loan: number): string | undefined {
    if (loan <= 0) return undefined;
    const saved = Math.round((loan * 0.001) / 100) * 100;
    return pick([
      `0,1 prosentpoeng lavere rente sparer deg om lag ${kr(saved)} i året på et lån på ${kr(loan)}.`,
      `0.1 percentage point less interest saves you about ${kr(saved)} a year on a loan of ${kr(loan)}.`,
    ]);
  },
  fee(feeMonthly: number, years: number): string | undefined {
    if (feeMonthly <= 0) return undefined;
    return pick([
      `${kr(feeMonthly)} i måneden blir ${kr(feeMonthly * 12 * years)} over ${amount(years)} år.`,
      `${kr(feeMonthly)} a month adds up to ${kr(feeMonthly * 12 * years)} over ${amount(years)} years.`,
    ]);
  },
  /** Five years shorter: higher monthly amount, how much interest saved. */
  term(loan: number, ratePct: number, years: number): string | undefined {
    if (loan <= 0 || years <= 5) return undefined;
    const shorter = years - 5;
    const a = annuityPayment(loan, ratePct, years);
    const b = annuityPayment(loan, ratePct, shorter);
    const savedInterest = a * years * 12 - b * shorter * 12;
    const r = (n: number) => Math.round(n / 100) * 100;
    return pick([
      `Med ${amount(shorter)} år i stedet for ${amount(years)} betaler du ${kr(r(b - a))} mer i måneden, men sparer om lag ${kr(r(savedInterest))} i renter.`,
      `With ${amount(shorter)} years instead of ${amount(years)} you pay ${kr(r(b - a))} more a month, but save about ${kr(r(savedInterest))} in interest.`,
    ]);
  },
};

export const whatIsThis = () => pick(['Hva er dette?', 'What is this?']);
export const whatIs = (thing: string) => pick([`Hva betyr «${thing}»?`, `What does “${thing}” mean?`]);
