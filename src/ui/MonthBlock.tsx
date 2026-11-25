/**
 * The month under the listing's monthly cost: one small line with what is
 * left of your pay, which unfolds into the bar and the rows that add up to
 * it, and one verdict in plain words when something is off. Red for over
 * what you can buy for, amber for tight today or fragile if the rate rises.
 */
import { ArrowUpToLine, ChevronRight, TrendingUp, TriangleAlert } from 'lucide-preact';
import type { MonthlyCost } from '../lib/cost';
import { pick } from '../lib/explain';
import type { FitMark } from '../lib/fit';
import { amount, kr } from '../lib/format';
import type { MonthSplit } from '../lib/month';
import { useState } from 'preact/hooks';
import { saveSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { MonthBar, shown, verdictWords } from './MonthBar';

export function MonthBlock({ m, cost, mark, settings }: { m: MonthSplit; cost: MonthlyCost; mark?: FitMark; settings: Settings }) {
  const v = shown(m);
  const rent = cost.kind === 'rent';
  const limit = mark?.kind === 'limit' ? limitWords(cost, settings, mark.over) : undefined;
  const words = limit ? undefined : verdictWords(m);
  const open = settings.monthOpen;
  // Unfold with a short motion only when clicked here, not on every page that opens it remembered.
  const [clicked, setClicked] = useState(false);
  const tight = m.verdict === 'tight' && !limit;
  return (
    <div class="bb-month">
      <button
        type="button"
        class="bb-month-toggle"
        aria-expanded={open}
        aria-controls="bb-month-more"
        onClick={() => {
          setClicked(true);
          saveSettings({ monthOpen: !open });
        }}
      >
        <ChevronRight aria-hidden="true" />
        <span>
          <span class={`bb-num${tight ? ' bb-month-tight' : ''}`}>{v.left < 0 ? `−${kr(-v.left)}` : kr(v.left)}</span>{' '}
          {pick(['igjen av lønna', 'left of your pay', 'igjen av lønna deres'])}
        </span>
      </button>
      {open && (
        <div id="bb-month-more" class={`bb-month-more${clicked ? ' bb-month-more--new' : ''}`}>
      <MonthBar m={m} muted={!!limit || mark?.kind === 'equity'} class="bb-mb--wide" />
      <dl class="bb-month-rows">
        <Row
          swatch="bo"
          label={rent ? pick(['Husleie', 'Rent']) : pick(['Bokostnad', 'Living cost'])}
          hint={
            rent
              ? pick(['Penger ut av vinduet. Når du leier, er alt bokostnad.', 'Money out the window. When you rent, all of it is living cost.', 'Penger ut av vinduet. Når dere leier, er alt bokostnad.'])
              : pick(['Penger ut av vinduet, som en husleie. Renter etter fradrag og felleskostnader.', 'Money out the window, like rent. Interest after the deduction, and shared costs.'])
          }
          value={kr(v.bo)}
        />
        {!rent && (
          <Row
            swatch="ned"
            label={pick(['Nedbetaling', 'Paying down'])}
            hint={pick(['Avdragene på lånet. Du kan se på det som sparing i boligen.', 'The repayments on the loan. You can think of it as saving in the home.', 'Avdragene på lånet. Dere kan se på det som sparing i boligen.'])}
            value={kr(v.ned)}
          />
        )}
        <Row
          swatch="left"
          strong
          tight={m.verdict === 'tight' && !limit}
          label={pick(['Igjen til deg', 'Left for you', 'Igjen til dere'])}
          hint={
            m.want > 0
              ? pick([`av ${amount(m.pay)} kr utbetalt · du ønsket deg ${amount(m.want)}`, `of NOK ${amount(m.pay)} take-home pay · you wanted ${amount(m.want)}`, `av ${amount(m.pay)} kr utbetalt · dere ønsket dere ${amount(m.want)}`])
              : pick([`av ${amount(m.pay)} kr utbetalt`, `of NOK ${amount(m.pay)} take-home pay`])
          }
          value={kr(v.left)}
        />
      </dl>
        </div>
      )}
      {limit && (
        <p class="bb-month-verdict bb-month-verdict--limit">
          <ArrowUpToLine aria-hidden="true" />
          <span>{limit}</span>
        </p>
      )}
      {words && (
        <p class="bb-month-verdict">
          {m.verdict === 'tight' ? <TriangleAlert aria-hidden="true" /> : <TrendingUp aria-hidden="true" />}
          <span>{words}</span>
        </p>
      )}
    </div>
  );
}

function Row(props: { swatch: 'bo' | 'ned' | 'left'; label: string; hint: string; value: string; strong?: boolean; tight?: boolean }) {
  return (
    <div class={`bb-month-row${props.strong ? ' bb-month-row--strong' : ''}`}>
      <dt>
        <span class={`bb-swatch bb-swatch--${props.swatch}`} aria-hidden="true" />
        <span>
          {props.label}
          <small>{props.hint}</small>
        </span>
      </dt>
      <dd class={`bb-num${props.tight ? ' bb-month-tight' : ''}`}>{props.value}</dd>
    </div>
  );
}

/** "Lånet blir … Banken låner deg opptil …, så du mangler …" */
function limitWords(cost: MonthlyCost, s: Settings, over: number): string | undefined {
  if (cost.kind !== 'buy') return undefined;
  const equity = s.household?.equity ?? s.equity;
  const need = Math.max(0, cost.total - equity);
  const lend = s.canBorrow ?? 0;
  const debt = cost.sharedDebt > 0;
  const fromIncome = s.canBorrowFrom === 'income';
  return pick([
    `${debt ? 'Lånet og fellesgjelden blir' : 'Lånet blir'} ${kr(need)}. ${fromIncome ? 'Med inntekten din låner banken trolig ut' : 'Banken låner deg'} opptil ${kr(lend)}, så du mangler ${kr(over)}.`,
    `${debt ? 'The loan and shared debt come to' : 'The loan comes to'} ${kr(need)}. ${fromIncome ? 'With your income, banks likely lend' : 'The bank lends you'} up to ${kr(lend)}, so you're ${kr(over)} short.`,
    `${debt ? 'Lånet og fellesgjelden blir' : 'Lånet blir'} ${kr(need)}. ${fromIncome ? 'Med inntekten deres låner banken trolig ut' : 'Banken låner dere'} opptil ${kr(lend)}, så dere mangler ${kr(over)}.`,
  ]);
}
