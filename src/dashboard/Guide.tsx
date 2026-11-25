import { ArrowLeft, ArrowRight, Check, User, Users } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_SETTINGS, DEFAULT_YEARS } from '../lib/defaults';
import { explain, pick } from '../lib/explain';
import { household, MAX_DEBT_TO_INCOME, newOfferId } from '../lib/finance';
import { wantLeft } from '../lib/month';
import { amount, kr, parseInput } from '../lib/format';
import { NumberInput } from '../ui/NumberInput';
import { formatTyping, numStyle } from '../lib/numberInput';
import { getOffers, getSettings, saveOffers, saveSettings } from '../lib/store';
import { countWord } from '../lib/i18n';
import { meLabel, partnerLabel } from '../ui/names';
import type { ListingKind, OffersState, Settings } from '../lib/types';
import { aimKind } from '../lib/aim';
import { AimTiles } from './Aim';

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
/** An amount given before, as the field would show it while typing. */
const given = (n: number) => (n ? formatTyping(String(n), 0, numStyle(0)).text : '');

type Step = 'aim' | 'who' | 'names' | 'equity' | 'split' | 'pay' | 'left' | 'offer' | 'gross';
type PayBy = Settings['payBy'];

/**
 * Should Finances open on the walk-through by itself? Only for someone who
 * hasn't been through it, skipped it, or set anything up already: no loan
 * offer, buying alone and the equity still at the starting value.
 */
export function guideFirst(s: Settings, o: OffersState): boolean {
  if (s.guideDone) return false;
  // Once it has opened by itself it stays until Ferdig or Hopp over, even if
  // the answers given so far (two of you, an equity) would now say otherwise.
  if (s.guideOpen) return true;
  return o.offers.length === 0 && !s.together && !s.equityGiven && s.equity === DEFAULT_SETTINGS.equity;
}

/**
 * The walk-through of Finances: one plain question at a time, written like a
 * friend who knows banking. While it is open it is all the page shows. Every
 * answer is saved when you go on, so leaving half-way keeps what you said.
 * Buying together adds the questions only a pair has: names, what each of
 * you brings and how you split the monthly cost. It starts by asking whether
 * you buy or rent, unless that is known already; renting skips equity and
 * the loan offer.
 */
export function Guide(props: { settings: Settings; offers: OffersState; onClose: () => void }) {
  const { settings, offers } = props;
  // Fixed when the guide opens, so adding an offer mid-way doesn't shift the steps.
  const [askOffer] = useState(() => offers.offers.length === 0);
  // Gross income only matters until the bank's amount is typed in Lånetilbud.
  const [askGross] = useState(() => !offers.amount);
  const [askAim] = useState(() => settings.aim === 'ask');
  const [aimPicked, setAimPicked] = useState<ListingKind>();
  const aim = aimPicked ?? aimKind(settings);
  const rent = aim === 'rent';
  const [rentPay, setRentPay] = useState<Settings['rentPayBy']>(settings.rentPayBy);
  const [together, setTogether] = useState(settings.together);
  const [payBy, setPayBy] = useState<PayBy>(settings.payBy);
  const [i, setI] = useState(0);
  const [myName, setMyName] = useState(settings.myName);
  const [partnerName, setPartnerName] = useState(settings.partner.name);
  // Answers already given are filled in, so coming back half-way or
  // reopening shows them as yours, not as grey examples.
  const [equity, setEquity] = useState(settings.equityGiven || settings.equity !== DEFAULT_SETTINGS.equity ? given(settings.equity) : '');
  const [partnerEquity, setPartnerEquity] = useState(given(settings.partner.equity));
  const [own, setOwn] = useState(settings.ownershipPct);
  const [start] = useState(() => ({ equity: settings.equity, partnerEquity: settings.partner.equity, own: settings.ownershipPct }));
  const [ownTouched, setOwnTouched] = useState(false);
  const [income, setIncome] = useState(given(settings.incomeMonthly));
  const [partnerIncome, setPartnerIncome] = useState(given(settings.partner.incomeMonthly));
  const [left, setLeft] = useState(given(wantLeft({ ...settings, household: household(settings) })));
  const [gross, setGross] = useState(given(settings.incomeYearly));
  const [partnerGross, setPartnerGross] = useState(given(settings.partner.incomeYearly ?? 0));
  const [bank, setBank] = useState('');
  const [rate, setRate] = useState('');
  const [years, setYears] = useState('');

  const steps: Step[] = rent
    ? [
        ...(askAim ? (['aim'] as Step[]) : []),
        'who',
        ...(together ? (['names', 'split'] as Step[]) : []),
        'pay',
        'left',
      ]
    : [
        ...(askAim ? (['aim'] as Step[]) : []),
        'who',
        ...(together ? (['names', 'equity', 'split'] as Step[]) : (['equity'] as Step[])),
        'pay',
        'left',
        ...(askOffer ? (['offer'] as Step[]) : []),
        ...(askGross ? (['gross'] as Step[]) : []),
      ];
  const step = steps[Math.min(i, steps.length - 1)];
  const last = i >= steps.length - 1;
  const me = myName.trim() || meLabel();
  const other = partnerName.trim() || partnerLabel();

  const L = {
    estimate: pick(['Mitt anslag', 'My estimate']),
    // "Spørsmål" is neuter: one is "ett", not "én".
    title: pick([`${cap(countWord(steps.length))} spørsmål, så regner vi riktig`, `${cap(countWord(steps.length))} questions, and the numbers add up`]),
    of: pick([`${i + 1} av ${steps.length}`, `${i + 1} of ${steps.length}`]),
    skip: pick(['Hopp over', 'Skip']),
    back: pick(['Tilbake', 'Back']),
    next: pick(['Neste', 'Next']),
    done: pick(['Ferdig', 'Done']),
  };

  const finish = async () => {
    await saveSettings({ guideDone: true, guideOpen: false });
    props.onClose();
  };

  const num = (s: string) => {
    const n = parseInput(s);
    return n != null && n >= 0 ? n : undefined;
  };

  const saveStep = async () => {
    if (step === 'names')
      await saveSettings({
        myName: myName.trim(),
        partner: { ...(await getSettings()).partner, name: partnerName.trim() },
      });
    if (step === 'equity') {
      const a = num(equity);
      if (a != null) await saveSettings({ equity: a });
      const b = num(partnerEquity);
      if (together && b != null)
        await saveSettings({
          partner: { ...(await getSettings()).partner, equity: b },
        });
    }
    if (step === 'split' && rent) await saveSettings({ rentPayBy: rentPay });
    if (step === 'left') {
      const b = num(left);
      if (b != null) await saveSettings({ leftMonthly: b, budgetMonthly: 0 });
    }
    if (step === 'gross') {
      const cur = await getSettings();
      const a = num(gross);
      const b = num(partnerGross);
      await saveSettings({
        ...(a != null ? { incomeYearly: a } : {}),
        ...(together ? { partner: { ...cur.partner, ...(b != null ? { incomeYearly: b } : {}) } } : {}),
      });
    }
    if (step === 'split' && !rent) {
      // Nobody owns a rental, so the rent follows income when the monthly
      // cost does, and is otherwise shared equally.
      await saveSettings({
        payBy,
        rentPayBy: payBy === 'income' ? 'income' : 'equal',
        ...(payBy === 'ownership' ? { ownershipPct: own } : {}),
      });
    }
    if (step === 'pay') {
      const cur = await getSettings();
      const a = num(income);
      const b = num(partnerIncome);
      await saveSettings({
        ...(a != null ? { incomeMonthly: a } : {}),
        ...(together ? { partner: { ...cur.partner, ...(b != null ? { incomeMonthly: b } : {}) } } : {}),
      });
    }
    if (step === 'offer') {
      const r = parseInput(rate);
      if (r != null && r > 0 && r < 100) {
        const y = parseInput(years);
        const id = newOfferId();
        const cur = await getOffers();
        await saveOffers({
          ...cur,
          offers: [
            ...cur.offers,
            {
              id,
              bank: bank.trim() || L.estimate,
              ratePct: r,
              years: y && y > 0 && y <= 50 ? y : DEFAULT_YEARS,
              feeMonthly: 0,
              setupFee: 0,
            },
          ],
          selected: cur.selected ?? id,
        });
      }
    }
  };

  // On a first visit neither tile looks chosen; once answered, the answer shows.
  // Picked in this round (seen again after Tilbake), or answered before.
  const [picked, setPicked] = useState(false);
  const known = picked || settings.guideDone || settings.together;
  // A tile is the answer: one click saves it and moves on.
  const choose = async (v: boolean) => {
    setPicked(true);
    setTogether(v);
    await saveSettings({ together: v });
    setI(i + 1);
  };
  const chooseAim = async (k: ListingKind) => {
    setAimPicked(k);
    await saveSettings({ aim: k });
    setI(i + 1);
  };

  const next = async (e: Event) => {
    e.preventDefault();
    await saveStep();
    if (step === 'equity' && together && !ownTouched) {
      // Whoever puts in more usually owns more: start the share there. A share
      // chosen before is kept unless the amounts changed just now.
      const a = num(equity) ?? settings.equity;
      const b = num(partnerEquity) ?? settings.partner.equity;
      const changed = a !== start.equity || b !== start.partnerEquity;
      if (a > 0 && b > 0 && (changed || start.own === DEFAULT_SETTINGS.ownershipPct)) setOwn(Math.round((a / (a + b)) * 20) * 5);
    }
    if (last) await finish();
    else setI(i + 1);
  };

  // What the live lines count from: the answers so far, else what was saved.
  const payNow = (num(income) ?? settings.incomeMonthly) + (together ? (num(partnerIncome) ?? settings.partner.incomeMonthly) : 0);
  const grossNow = (num(gross) ?? 0) + (together ? (num(partnerGross) ?? 0) : 0);

  // Said once, on the first question.
  const calm = pick(['Alt dette kan du endre senere, så ingen stress.', 'You can change all of this later, no stress.']);

  return (
    <section class="bb-guide" aria-labelledby="bb-guide-q">
      <div class="bb-guide-top">
        <span class="bb-guide-title">{L.title}</span>
        <span class="bb-guide-count bb-num">{L.of}</span>
        <button type="button" class="bb-link bb-small" onClick={finish}>
          {L.skip}
        </button>
      </div>
      <form onSubmit={next}>
        {step === 'aim' && (
          <Q key="aim" q={pick(['Skal du kjøpe eller leie?', 'Are you buying or renting?'])} note={i === 0 ? calm : undefined}>
            <AimTiles value={aimPicked} onPick={chooseAim} />
          </Q>
        )}
        {step === 'who' && (
          <Q
            key="who"
            note={i === 0 ? calm : undefined}
            q={rent ? pick(['Leier du alene, eller er dere to?', 'Are you renting on your own, or are there two of you?']) : pick(['Kjøper du alene, eller er dere to?', 'Are you buying on your own, or are there two of you?'])}
          >
            <div class="bb-guide-tiles" role="group" aria-label={pick(['Alene eller sammen', 'On your own or together'])}>
              <button type="button" class="bb-guide-tile" aria-pressed={known && !together} onClick={() => choose(false)}>
                <User aria-hidden="true" />
                {pick(['Bare meg', 'Just me'])}
              </button>
              <button type="button" class="bb-guide-tile" aria-pressed={known && together} onClick={() => choose(true)}>
                <Users aria-hidden="true" />
                {pick(['Vi er to', 'Two of us'])}
              </button>
            </div>
          </Q>
        )}
        {step === 'names' && (
          <Q
            key="names"
            q={pick(['Hva heter dere?', 'What are your names?'])}
          >
            <div class="bb-guide-fields">
              <Input label={pick(['Ditt fornavn', 'Your first name'])} value={myName} set={setMyName} placeholder={meLabel()} text />
              <Input label={pick(['Den andres', 'Theirs'])} value={partnerName} set={setPartnerName} placeholder={partnerLabel()} text />
            </div>
          </Q>
        )}
        {step === 'equity' && !together && (
          <Q key="equity" q={pick(['Hvor mye har du spart opp til boligen?', 'How much have you saved for the home?'])} note={explain('equity')}>
            <Input label="kr" value={equity} set={setEquity} placeholder={amount(settings.equity)} />
          </Q>
        )}
        {step === 'equity' && together && (
          <Q
            key="equity2"
            q={pick(['Hvor mye har hver av dere spart opp?', 'How much has each of you saved?'])}
            note={pick([
              'Pengene hver av dere legger i kjøpet: sparepenger, BSU og det familien eventuelt gir. Banken vil at dere til sammen har minst 10 % av prisen selv, og omkostningene kommer i tillegg. En gave teller som egenkapital, et lån fra familien teller som gjeld.',
              'The money each of you puts into the purchase: savings, BSU and anything family gives you. Banks want at least 10 % of the price from the two of you, with purchase costs on top. A gift counts as equity; a loan from family counts as debt.',
            ])}
          >
            <div class="bb-guide-fields">
              <Input label={`${me}, kr`} value={equity} set={setEquity} placeholder={amount(settings.equity)} />
              <Input label={`${other}, kr`} value={partnerEquity} set={setPartnerEquity} placeholder={settings.partner.equity ? amount(settings.partner.equity) : '0'} />
            </div>
          </Q>
        )}
        {step === 'split' && rent && (
          <Q key="split-rent" q={pick(['Hvordan deler dere husleien?', 'How do you split the rent?'])}>
            <fieldset class="bb-choice bb-guide-choice">
              <legend class="bb-sr">{pick(['Slik deles husleien', 'How the rent is split'])}</legend>
              {(['equal', 'income'] as const).map((v) => (
                <label key={v}>
                  <input type="radio" name="bb-guide-rent-pay" checked={rentPay === v} onChange={() => setRentPay(v)} />
                  {v === 'income' ? pick(['Etter hva hver får utbetalt', 'By what each of you takes home']) : pick(['Likt', 'Equally'])}
                </label>
              ))}
            </fieldset>
          </Q>
        )}
        {step === 'split' && !rent && (
          <Q
            key="split"
            q={pick(['Hvordan deler dere boligkostnadene hver måned?', 'How do you split the monthly cost of the home?'])}
            note={pick([
              'Det er lånet, felleskostnadene og de kommunale avgiftene. Strøm, internett og forsikring er ikke med. Det vanlige er at den som legger inn mer egenkapital, eier mer, og betaler etter det.',
              'That’s the loan, the shared costs and the municipal fees. Power, internet and insurance aren’t included. Usually whoever puts in more equity owns more, and pays by that.',
            ])}
          >
            <fieldset class="bb-choice bb-guide-choice">
              <legend class="bb-sr">{pick(['Slik deles månedskostnaden', 'How the monthly cost is split'])}</legend>
              {(['ownership', 'income', 'equal'] as const).map((v) => (
                <label key={v}>
                  <input type="radio" name="bb-guide-pay" checked={payBy === v} onChange={() => setPayBy(v)} />
                  {v === 'ownership'
                    ? pick(['Etter hvor mye hver eier', 'By how much each of you owns'])
                    : v === 'income'
                      ? pick(['Etter hva hver får utbetalt', 'By what each of you takes home'])
                      : pick(['Likt', 'Equally'])}
                </label>
              ))}
            </fieldset>
            {payBy === 'ownership' && (
              <div class="bb-split-own bb-guide-own">
                <label for="bb-guide-own">{pick(['Hvem eier hvor mye', 'Who owns how much'])}</label>
                <input
                  id="bb-guide-own"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={own}
                  aria-valuetext={`${me} ${own} %, ${other} ${100 - own} %`}
                  onInput={(e) => {
                    setOwn(Number((e.target as HTMLInputElement).value));
                    setOwnTouched(true);
                  }}
                />
                <span class="bb-num">
                  {me} {own} % · {other} {100 - own} %
                </span>
              </div>
            )}
          </Q>
        )}
        {step === 'pay' && !together && (
          <Q
            key="pay"
            q={pick(['Hvor mye får du utbetalt i måneden?', 'How much do you take home a month?'])}
            note={pick(['Lønna etter skatt, slik den kommer inn på kontoen. Da kan vi vise hva du har igjen med hver bolig.', 'Your pay after tax, as it reaches your account. Then we can show what you have left with each home.'])}
          >
            <Input label="kr" value={income} set={setIncome} placeholder="40 000" />
          </Q>
        )}
        {step === 'pay' && together && (
          <Q
            key="pay2"
            q={pick(['Hvor mye får dere utbetalt i måneden?', 'How much do you each take home a month?'])}
            note={pick(['Lønna etter skatt for hver av dere, slik den kommer inn på kontoen.', 'Each of your pay after tax, as it reaches your account.'])}
          >
            <div class="bb-guide-fields">
              <Input label={`${me}, kr`} value={income} set={setIncome} placeholder="40 000" />
              <Input label={`${other}, kr`} value={partnerIncome} set={setPartnerIncome} placeholder="40 000" />
            </div>
          </Q>
        )}
        {step === 'left' && (
          <Q
            key="left"
            q={
              rent
                ? pick(['Hvor mye ønsker du å ha igjen hver måned når husleia er betalt?', 'How much do you want left each month once the rent is paid?', 'Hvor mye ønsker dere å ha igjen hver måned når husleia er betalt?'])
                : pick(['Hvor mye ønsker du å ha igjen hver måned når boligen er betalt?', 'How much do you want left each month once the home is paid for?', 'Hvor mye ønsker dere å ha igjen hver måned når boligen er betalt?'])
            }
            note={
              rent
                ? pick([
                    'Det som er igjen av lønna når husleia er trukket. Resten går til mat, forsikringer, sparing, ferie og alt annet. Vi sier ifra når en bolig gir deg mindre.',
                    'What’s left of your pay once the rent is taken. The rest goes to food, insurance, savings, holidays and everything else. We’ll tell you when a home leaves you less.',
                    'Det som er igjen av lønna når husleia er trukket. Resten går til mat, forsikringer, sparing, ferie og alt annet. Vi sier ifra når en bolig gir dere mindre.',
                  ])
                : pick([
                    'Det som er igjen av lønna når lånet (renter og avdrag), felleskostnadene og kommunale avgifter er trukket. Resten går til mat, forsikringer, sparing, ferie og alt annet. Vi sier ifra når en bolig gir deg mindre.',
                    'What’s left of your pay once the loan (interest and repayments), shared costs and municipal fees are taken. The rest goes to food, insurance, savings, holidays and everything else. We’ll tell you when a home leaves you less.',
                    'Det som er igjen av lønna når lånet (renter og avdrag), felleskostnadene og kommunale avgifter er trukket. Resten går til mat, forsikringer, sparing, ferie og alt annet. Vi sier ifra når en bolig gir dere mindre.',
                  ])
            }
          >
            <Input label="kr" value={left} set={setLeft} placeholder="20 000" />
            {payNow > 0 && num(left) != null && (
              <p class="bb-guide-live">
                {rent
                  ? pick([`Da kan husleia være opptil ${kr(Math.max(0, payNow - (num(left) ?? 0)))} i måneden.`, `Then the rent can be up to ${kr(Math.max(0, payNow - (num(left) ?? 0)))} a month.`])
                  : pick([
                      `Da kan boligen koste deg opptil ${kr(Math.max(0, payNow - (num(left) ?? 0)))} i måneden.`,
                      `Then the home can cost you up to ${kr(Math.max(0, payNow - (num(left) ?? 0)))} a month.`,
                      `Da kan boligen koste dere opptil ${kr(Math.max(0, payNow - (num(left) ?? 0)))} i måneden.`,
                    ])}
              </p>
            )}
          </Q>
        )}
        {step === 'gross' && (
          <Q
            key="gross"
            q={together ? pick(['Hva tjener dere i året, før skatt?', 'What do you each earn a year, before tax?']) : pick(['Hva tjener du i året, før skatt?', 'What do you earn a year, before tax?'])}
            note={pick([
              'Står på skattemeldingen. Banker låner sjelden ut mer enn fem ganger det, så vi bruker det frem til du har beløpet fra banken.',
              'It’s on your tax return. Banks rarely lend more than five times that, so we use it until you have the bank’s amount.',
            ])}
          >
            {together ? (
              <div class="bb-guide-fields">
                <Input label={`${me}, kr`} value={gross} set={setGross} placeholder="600 000" />
                <Input label={`${other}, kr`} value={partnerGross} set={setPartnerGross} placeholder="600 000" />
              </div>
            ) : (
              <Input label="kr" value={gross} set={setGross} placeholder="600 000" />
            )}
            {grossNow > 0 && (
              <p class="bb-guide-live">
                {pick([
                  `Da kan du trolig låne opptil ${kr(grossNow * MAX_DEBT_TO_INCOME)}.`,
                  `Then you can likely borrow up to ${kr(grossNow * MAX_DEBT_TO_INCOME)}.`,
                  `Da kan dere trolig låne opptil ${kr(grossNow * MAX_DEBT_TO_INCOME)}.`,
                ])}
              </p>
            )}
          </Q>
        )}
        {step === 'offer' && (
          <Q
            key="offer"
            q={
              together
                ? pick(['Hvilken rente har banken tilbudt dere?', 'What interest rate did the bank offer you?'])
                : pick(['Hvilken rente har banken tilbudt deg?', 'What interest rate did the bank offer you?'])
            }
            note={
              together
                ? pick([
                    'Står i lånetilbudet, som nominell rente. Har dere ikke snakket med banken ennå, skriv inn et anslag. Dere kan bytte det ut når tilbudet kommer.',
                    'It’s in the loan offer, as the nominal rate. If you haven’t talked to a bank yet, put in a guess. You can swap it for the real offer later.',
                  ])
                : pick([
                    'Står i lånetilbudet, som nominell rente. Har du ikke snakket med banken ennå, skriv inn et anslag. Du kan bytte det ut når tilbudet kommer.',
                    'It’s in the loan offer, as the nominal rate. If you haven’t talked to a bank yet, put in a guess. You can swap it for the real offer later.',
                  ])
            }
          >
            <div class="bb-guide-fields">
              <Input label={pick(['Bank', 'Bank'])} value={bank} set={setBank} placeholder={L.estimate} wide text />
              <Input label={pick(['Rente, %', 'Rate, %'])} value={rate} set={setRate} placeholder="5,0" decimals={2} />
              <Input label={pick(['År å betale ned', 'Years to repay'])} value={years} set={setYears} placeholder={String(DEFAULT_YEARS)} />
            </div>
          </Q>
        )}
        {step !== 'who' && step !== 'aim' && (
          <div class="bb-guide-nav">
            {i > 0 && (
              <button type="button" class="bb-btn bb-btn--quiet" onClick={() => setI(i - 1)}>
                <ArrowLeft aria-hidden="true" />
                {L.back}
              </button>
            )}
            <button type="submit" class="bb-btn bb-btn--primary">
              {last ? <Check aria-hidden="true" /> : null}
              {last ? L.done : L.next}
              {!last ? <ArrowRight aria-hidden="true" /> : null}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

function Q(props: { q: string; note?: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  // Each question takes the cursor, so the guide can be answered by keyboard.
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLInputElement>('[aria-pressed=true], input:checked, input:not([type=radio])');
    el?.focus();
  }, []);
  return (
    <div class="bb-guide-step" ref={ref}>
      <h2 id="bb-guide-q" class="bb-serif">
        {props.q}
      </h2>
      {props.note && <p class="bb-explain">{props.note}</p>}
      {props.children}
    </div>
  );
}

function Input(props: { label: string; value: string; set: (v: string) => void; placeholder?: string; wide?: boolean; text?: boolean; decimals?: number }) {
  return (
    <label class={`bb-field${props.wide ? ' bb-field--wide' : ''}`}>
      <span>{props.label}</span>
      {props.text ? (
        <input class="bb-line-input" value={props.value} placeholder={props.placeholder} maxLength={40} onInput={(e) => props.set((e.target as HTMLInputElement).value)} />
      ) : (
        <NumberInput class="bb-line-input" value={props.value} placeholder={props.placeholder} decimals={props.decimals} onText={props.set} />
      )}
    </label>
  );
}
