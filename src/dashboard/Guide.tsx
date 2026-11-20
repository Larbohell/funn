import { ArrowLeft, ArrowRight, Check } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_YEARS } from '../lib/defaults';
import { explain, pick } from '../lib/explain';
import { newOfferId } from '../lib/finance';
import { amount, parseInput } from '../lib/format';
import { getOffers, saveOffers, saveSettings } from '../lib/store';
import { countWord } from '../lib/i18n';
import type { OffersState, Settings } from '../lib/types';

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * A short first-visit walk-through of Finances: one plain question per step,
 * written like a friend who knows banking. Every answer is saved as you go,
 * and it can be skipped or reopened at any time.
 */
export function Guide(props: { settings: Settings; offers: OffersState; onClose: () => void }) {
  const { settings, offers } = props;
  const hasOffer = offers.offers.length > 0;
  // Fixed when the guide opens, so adding an offer mid-way doesn't shift the steps.
  const [steps] = useState(() => (['equity', 'offer', 'extras', 'income'] as const).filter((s) => s !== 'offer' || !hasOffer));
  const [i, setI] = useState(0);
  const [equity, setEquity] = useState('');
  const [bank, setBank] = useState('');
  const [rate, setRate] = useState('');
  const [years, setYears] = useState('');
  const [extras, setExtras] = useState(amount(settings.buyExtrasMonthly));
  const [income, setIncome] = useState(settings.incomeMonthly ? amount(settings.incomeMonthly) : '');
  const step = steps[i];
  const last = i === steps.length - 1;

  const L = {
    estimate: pick(['Mitt anslag', 'My estimate']),
    title: pick([`${cap(countWord(steps.length))} spørsmål, så regner vi riktig`, `${cap(countWord(steps.length))} questions, and the numbers add up`]),
    of: pick([`${i + 1} av ${steps.length}`, `${i + 1} of ${steps.length}`]),
    skip: pick(['Hopp over', 'Skip']),
    back: pick(['Tilbake', 'Back']),
    next: pick(['Neste', 'Next']),
    done: pick(['Ferdig', 'Done']),
  };

  const finish = async () => {
    await saveSettings({ guideDone: true });
    props.onClose();
  };

  const saveStep = async () => {
    if (step === 'equity') {
      const n = parseInput(equity);
      if (n != null && n >= 0) await saveSettings({ equity: n });
    }
    if (step === 'offer') {
      const r = parseInput(rate);
      if (r != null && r > 0 && r < 100) {
        const y = parseInput(years);
        const id = newOfferId();
        const cur = await getOffers();
        await saveOffers({
          ...cur,
          offers: [...cur.offers, { id, bank: bank.trim() || L.estimate, ratePct: r, years: y && y > 0 && y <= 50 ? y : DEFAULT_YEARS, feeMonthly: 0, setupFee: 0 }],
          selected: cur.selected ?? id,
        });
      }
    }
    if (step === 'extras') {
      const n = parseInput(extras);
      if (n != null && n >= 0) await saveSettings({ buyExtrasMonthly: n });
    }
    if (step === 'income') {
      const n = parseInput(income);
      await saveSettings({ incomeMonthly: n != null && n > 0 ? n : 0 });
    }
  };

  const next = async (e: Event) => {
    e.preventDefault();
    await saveStep();
    if (last) await finish();
    else setI(i + 1);
  };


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
        {step === 'equity' && (
          <Q q={pick(['Hvor mye har du spart opp til boligen?', 'How much have you saved for the home?'])} note={explain('equity')}>
            <Input label="kr" value={equity} set={setEquity} placeholder={amount(settings.equity)} />
          </Q>
        )}
        {step === 'offer' && (
          <Q
            q={pick(['Hvilken rente har banken tilbudt deg?', 'What interest rate did the bank offer you?'])}
            note={pick([
              'Står i lånetilbudet, som nominell rente. Har du ikke snakket med banken ennå, skriv inn et anslag. Du kan bytte det ut når tilbudet kommer.',
              'It’s in the loan offer, as the nominal rate. If you haven’t talked to a bank yet, put in a guess. You can swap it for the real offer later.',
            ])}
          >
            <div class="bb-guide-fields">
              <Input label={pick(['Bank', 'Bank'])} value={bank} set={setBank} placeholder={L.estimate} wide text />
              <Input label={pick(['Rente, %', 'Rate, %'])} value={rate} set={setRate} placeholder="5,0" />
              <Input label={pick(['År å betale ned', 'Years to repay'])} value={years} set={setYears} placeholder={String(DEFAULT_YEARS)} />
            </div>
          </Q>
        )}
        {step === 'extras' && (
          <Q q={pick(['Hva koster det å bo, utenom lånet?', 'What does living there cost, besides the loan?'])} note={explain('buyExtras')}>
            <Input label={pick(['kr i måneden', 'NOK a month'])} value={extras} set={setExtras} />
          </Q>
        )}
        {step === 'income' && (
          <Q q={pick(['Hva får du utbetalt i måneden?', 'What are you paid each month?'])} note={`${explain('income')} ${pick(['Du kan la det stå tomt.', 'You can leave it empty.'])}`}>
            <Input label={pick(['kr etter skatt', 'NOK after tax'])} value={income} set={setIncome} />
          </Q>
        )}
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
      </form>
    </section>
  );
}

function Q(props: { q: string; note: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  // Each question takes the cursor, so the guide can be answered by keyboard.
  useEffect(() => ref.current?.querySelector('input')?.focus(), []);
  return (
    <div class="bb-guide-step" ref={ref}>
      <h2 id="bb-guide-q" class="bb-serif">
        {props.q}
      </h2>
      <p class="bb-explain">{props.note}</p>
      {props.children}
    </div>
  );
}

function Input(props: { label: string; value: string; set: (v: string) => void; placeholder?: string; wide?: boolean; text?: boolean }) {
  return (
    <label class={`bb-field${props.wide ? ' bb-field--wide' : ''}`}>
      <span>{props.label}</span>
      <input
        class="bb-line-input"
        value={props.value}
        placeholder={props.placeholder}
        inputMode={props.text ? undefined : 'decimal'}
        onInput={(e) => props.set((e.target as HTMLInputElement).value)}
      />
    </label>
  );
}
