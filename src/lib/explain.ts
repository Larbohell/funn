/**
 * Plain-language notes behind the "Hva er dette?" links: what a money word
 * means, in two short sentences, and, where we can, what it means for the
 * user's own numbers. Kept apart from i18n.ts so the copy can be reviewed as
 * one piece. Facts follow Finanstilsynet's and Forbrukerrådet's consumer
 * pages and the lending rules in force from 31 Dec 2024 (utlånsforskriften).
 */
import { amount, kr } from './format';
import { choose } from './i18n';
import { annuityPayment } from './loan';

/** [bokmål, English], and optionally bokmål for two together ("dere"). */
type Pair = readonly [nb: string, en: string] | readonly [nb: string, en: string, nbTogether: string];

const NOTES = {
  equity: [
    'Pengene du selv legger i kjøpet: sparepenger, BSU og det familien eventuelt gir deg. Banken vil at du har minst 10 % av prisen selv, og omkostningene kommer i tillegg. En gave teller som egenkapital, et lån fra familien teller som gjeld.',
    'The money you put into the purchase yourself: savings, BSU and anything family gives you. Banks want at least 10 % of the price from you, with purchase costs on top. A gift counts as equity; a loan from family counts as debt.', 'Pengene dere selv legger i kjøpet: sparepenger, BSU og det familien eventuelt gir dere. Banken vil at dere har minst 10 % av prisen selv, og omkostningene kommer i tillegg. En gave teller som egenkapital, et lån fra familien teller som gjeld.',
  ],
  loanAmount: [
    'Beløpet som står på lånetilbudet eller finansieringsbeviset ditt. Med egenkapitalen din blir det det du kan kjøpe for, og boliger med høyere totalpris får et merke i søket. Tilbudene sammenlignes også på dette beløpet.',
    'The amount on your loan offer or financing certificate. Together with your equity it’s what you can buy for, and homes with a higher total price get a mark in the search. The offers are compared on this amount too.', 'Beløpet som står på lånetilbudet eller finansieringsbeviset deres. Med egenkapitalen deres blir det det dere kan kjøpe for, og boliger med høyere totalpris får et merke i søket. Tilbudene sammenlignes også på dette beløpet.',
  ],
  nominalRate: [
    'Renten banken oppgir, per år. Den viser hva selve lånet koster, uten gebyrene.',
    'The interest rate the bank quotes, per year. It shows what the loan itself costs, without the fees.',
  ],
  effectiveRate: [
    'Renten med alle gebyrene regnet inn. Bruk den når du sammenligner tilbud: lavest effektiv rente er billigst.',
    'The rate with every fee counted in. Use it to compare offers: the lowest effective rate is the cheapest.', 'Renten med alle gebyrene regnet inn. Bruk den når dere sammenligner tilbud: lavest effektiv rente er billigst.',
  ],
  loanFee: [
    'Et fast gebyr banken tar hver gang du betaler på lånet, som regel hver måned.',
    'A fixed fee the bank charges each time you pay on the loan, usually every month.', 'Et fast gebyr banken tar hver gang dere betaler på lånet, som regel hver måned.',
  ],
  setupFee: [
    'Et engangsgebyr banken tar når lånet opprettes. Det kommer på toppen av renten, så det er med i den effektive renten.',
    'A one-off fee the bank charges when the loan is set up. It comes on top of the interest, so it is part of the effective rate.',
  ],
  term: [
    'Hvor mange år du betaler ned lånet over. Lengre tid gir lavere beløp hver måned, men du betaler mer rente til sammen.',
    'How many years you pay the loan back over. A longer term lowers the monthly amount, but you pay more interest overall.', 'Hvor mange år dere betaler ned lånet over. Lengre tid gir lavere beløp hver måned, men dere betaler mer rente til sammen.',
  ],
  monthlyPayment: [
    'Renter, avdrag og termingebyr. Vi regner med like store innbetalinger hver måned (annuitetslån), som er det vanligste.',
    'Interest, repayment and the monthly fee. We assume equal payments every month (an annuity loan), the most common kind.',
  ],
  totalCredit: [
    'Alt lånet koster utover beløpet du låner: renter og gebyrer gjennom hele lånetiden, om renten holder seg som nå. Den blir høyere jo lengre lånetiden er, så sammenlign tilbudene på effektiv rente.',
    'Everything the loan costs beyond the amount you borrow: interest and fees over the whole term, if the rate stays where it is. It grows with a longer term, so compare offers on the effective rate.', 'Alt lånet koster utover beløpet dere låner: renter og gebyrer gjennom hele lånetiden, om renten holder seg som nå. Den blir høyere jo lengre lånetiden er, så sammenlign tilbudene på effektiv rente.',
  ],
  expectedPrice: [
    'Prisantydningen er meglerens anslag. Mange boliger går over, så skriv gjerne inn det du tror du må by.',
    'The asking price is the agent’s estimate. Many homes sell above it, so type in what you think you’ll have to bid.', 'Prisantydningen er meglerens anslag. Mange boliger går over, så skriv gjerne inn det dere tror dere må by.',
  ],
  salesCosts: [
    'Utgifter ved kjøpet i tillegg til prisen. For selveierboliger er det mest dokumentavgift: 2,5 % av prisen og eventuell fellesgjeld, men for nye boliger bare av tomteverdien. Andels- og aksjeboliger har ingen dokumentavgift, bare gebyrer.',
    'Costs of buying on top of the price. For freehold homes it is mostly stamp duty (dokumentavgift): 2.5 % of the price and any shared debt, but for new builds only of the plot’s value. Co-op and share homes pay no stamp duty, only fees.',
  ],
  sharedCost: [
    'Det du betaler til borettslaget eller sameiet hver måned. Det dekker ofte renter og avdrag på fellesgjelden, forsikring av bygget og drift.',
    'What you pay the housing co-op or owners’ association each month. It often covers interest and repayment on the shared debt, building insurance and running costs.', 'Det dere betaler til borettslaget eller sameiet hver måned. Det dekker ofte renter og avdrag på fellesgjelden, forsikring av bygget og drift.',
  ],
  sharedDebt: [
    'Din del av lånet til borettslaget eller sameiet. Renter og avdrag på den betaler du gjennom felleskostnadene, og banken regner den som en del av prisen.',
    'Your share of the co-op’s or owners’ association’s loan. You pay its interest and repayments through the monthly shared costs, and banks count it as part of the price.', 'Deres del av lånet til borettslaget eller sameiet. Renter og avdrag på den betaler dere gjennom felleskostnadene, og banken regner den som en del av prisen.',
  ],
  municipal: [
    'Vann, avløp og renovasjon til kommunen, og eiendomsskatt der kommunen har det. Annonsen oppgir det ofte per år; her står det per måned. I mange borettslag og sameier er det med i felleskostnadene.',
    'Water, sewage and waste charges, plus property tax where the municipality has it. Listings often give it per year; here it is per month. In many co-ops and owners’ associations it is part of the shared costs.',
  ],
  loanPayment: [
    'Det du betaler banken hver måned: renter, og avdrag som betaler ned selve lånet.',
    'What you pay the bank each month: interest, and repayments that pay down the loan itself.', 'Det dere betaler banken hver måned: renter, og avdrag som betaler ned selve lånet.',
  ],
  afterTax: [
    'Renter og termingebyr gjør skatten din lavere, med 22 % av beløpet (18,5 % i Finnmark og deler av Nord-Troms). Det gjelder også din del av rentene på fellesgjelden. Tallet gjelder første måned; fradraget blir mindre etter hvert som lånet går ned.',
    'Interest and loan fees lower your tax by 22 % of the amount (18.5 % in Finnmark and parts of Nord-Troms). Your share of the interest on the shared debt counts too. The figure is for the first month; the deduction shrinks as the loan goes down.', 'Renter og termingebyr gjør skatten deres lavere, med 22 % av beløpet (18,5 % i Finnmark og deler av Nord-Troms). Det gjelder også deres del av rentene på fellesgjelden. Tallet gjelder første måned; fradraget blir mindre etter hvert som lånet går ned.',
  ],
  equityNeeded: [
    'Lånet kan være høyst 90 % av prisen, og fellesgjelden regnes med. Du trenger altså 10 % selv, pluss omkostningene. Stiller noen tilleggssikkerhet for deg, for eksempel foreldrene dine, kan banken låne deg mer.',
    'The loan can be at most 90 % of the price, shared debt included. So you need 10 % yourself, plus the purchase costs. If someone puts up extra security for you, such as your parents, the bank can lend you more.', 'Lånet kan være høyst 90 % av prisen, og fellesgjelden regnes med. Dere trenger altså 10 % selv, pluss omkostningene. Stiller noen tilleggssikkerhet for dere, for eksempel foreldrene deres, kan banken låne dere mer.',
  ],
  budget: [
    'Det høyeste du vil bruke på boligen hver måned: lån, felleskostnader og kommunale avgifter.',
    'The most you want to spend on the home each month: loan, shared costs and municipal fees.', 'Det høyeste dere vil bruke på boligen hver måned: lån, felleskostnader og kommunale avgifter.',
  ],
} satisfies Record<string, Pair>;

export type ExplainKey = keyof typeof NOTES;

export const pick = (p: Pair) => choose(p);

export function explain(key: ExplainKey): string {
  return pick(NOTES[key]);
}

/** 22 % or 18,5 %, written the Norwegian way. */
const pct = (r = 0.22) => `${String(Math.round(r * 1000) / 10).replace('.', ',')} %`;
const pctEn = (r = 0.22) => `${Math.round(r * 1000) / 10} %`;

/** "Hva betyr det for deg": the same idea in the user's own numbers. */
export const why = {
  /** The first month's tax deduction in kroner, and what it is made of. */
  afterTax(c: { interest: number; loanFee: number; sharedInterest: number; taxDeduction: number; taxRate?: number }, together = false): string | undefined {
    if (c.taxDeduction <= 0) return undefined;
    const rate = pct(c.taxRate);
    const rateEn = pctEn(c.taxRate);
    const own = kr(Math.round(c.interest + c.loanFee));
    const shared = c.sharedInterest > 0 ? kr(Math.round(c.sharedInterest)) : '';
    const total = kr(Math.round(c.taxDeduction));
    const your = together ? 'deres' : 'din';
    return pick([
      shared
        ? `Første måned blir skatten ${your} om lag ${total} lavere: ${rate} av ${own} i renter og termingebyr og ${shared} i renter på fellesgjelden. Rentene på fellesgjelden er regnet med renten i lånetilbudet ${together ? 'deres' : 'ditt'}.`
        : `Første måned blir skatten ${your} om lag ${total} lavere: ${rate} av ${own} i renter og termingebyr.`,
      shared
        ? `In the first month your tax is about ${total} lower: ${rateEn} of ${own} in interest and loan fees and ${shared} in interest on the shared debt. The shared-debt interest uses the rate in your loan offer.`
        : `In the first month your tax is about ${total} lower: ${rateEn} of ${own} in interest and loan fees.`,
    ]);
  },
  /** What 100 000 kr more equity takes off the monthly payment. */
  equity(ratePct: number | undefined, years: number | undefined): string | undefined {
    if (!ratePct || !years) return undefined;
    const less = Math.round(annuityPayment(100_000, ratePct, years));
    return pick([
      `Hver 100 000 kr mer i egenkapital gjør lånet like mye mindre, om lag ${kr(less)} mindre i måneden med lånetilbudet du bruker.`,
      `Every 100,000 kr more equity makes the loan that much smaller, about ${kr(less)} less a month with the loan offer you use.`,
      `Hver 100 000 kr mer i egenkapital gjør lånet like mye mindre, om lag ${kr(less)} mindre i måneden med lånetilbudet dere bruker.`,
    ]);
  },
  /** What 0.1 percentage point less interest is worth in the first year. */
  rate(loan: number): string | undefined {
    if (loan <= 0) return undefined;
    const saved = Math.round((loan * 0.001) / 100) * 100;
    return pick([
      `0,1 prosentpoeng lavere rente sparer deg om lag ${kr(saved)} i året på et lån på ${kr(loan)}.`,
      `0.1 percentage point less interest saves you about ${kr(saved)} a year on a loan of ${kr(loan)}.`,
      `0,1 prosentpoeng lavere rente sparer dere om lag ${kr(saved)} i året på et lån på ${kr(loan)}.`,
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
      `Med ${amount(shorter)} år i stedet for ${amount(years)} betaler dere ${kr(r(b - a))} mer i måneden, men sparer om lag ${kr(r(savedInterest))} i renter.`,
    ]);
  },
};

export const whatIsThis = () => pick(['Hva er dette?', 'What is this?']);
export const whatIs = (thing: string) => pick([`Hva betyr «${thing}»?`, `What does “${thing}” mean?`]);
