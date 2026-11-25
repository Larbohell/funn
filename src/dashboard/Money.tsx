import { kr } from '../lib/format';
import { t } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { Settings, TrackedListing } from '../lib/types';
import { Editable } from '../ui/components';
import { ExplainNote, useExplain, WhatIs, type Explainer } from '../ui/Explain';
import { why, type ExplainKey } from '../lib/explain';
import { useEffect, useState } from 'preact/hooks';
import { pick } from '../lib/explain';
import { useOffers } from '../ui/state';
import { Buyers } from './Buyers';
import { Guide, guideFirst } from './Guide';
import { Offers } from './Offers';
import { aimKind } from '../lib/aim';
import { go } from './App';
import { household } from '../lib/finance';
import { forHome, wantLeft } from '../lib/month';
import { MonthBar } from '../ui/MonthBar';
import { amount } from '../lib/format';

/**
 * Your own numbers: what you bring to the purchase, your budget and the loan
 * offers you have; renting, only who pays and the budget. All of it feeds the monthly cost of every
 * home, so it lives together and apart from the extension's settings.
 */
export function Money({ book, settings, start }: { book: Map<string, TrackedListing>; settings: Settings; start?: boolean }) {
  const set = (p: Partial<Settings>) => saveSettings(p);
  const x = useExplain();
  const offers = useOffers();
  const [guide, setGuide] = useState<boolean>();
  // First visit: walk through it, unless something is set up already.
  // Decided once, so answering a question doesn't close the guide.
  useEffect(() => {
    if (guide === undefined && offers) {
      // Asked for (#money=start): the walk-through, whatever is set up.
      const open = start || guideFirst(settings, offers);
      setGuide(open);
      if (open && !settings.guideOpen) void saveSettings({ guideOpen: true });
    }
  }, [offers]);
  // Until the offers have loaded we don't know yet; show nothing rather than
  // flash the page and then swap it for the guide.
  if (guide === undefined) return <section class="bb-money" />;
  const rent = aimKind(settings) === 'rent';
  const hh = household(settings);
  const pay = hh.incomeMonthly;
  const gross = hh.incomeYearly ?? 0;
  const want = wantLeft({ ...settings, household: hh });
  const home = forHome({ ...settings, household: hh });
  const askGross = !rent && !!offers && !offers.amount;
  // While the walk-through is open it is the whole page, so nothing competes
  // with the one question in front of you.
  if (guide && offers)
    return (
      <section class="bb-money">
        <Guide settings={settings} offers={offers} onClose={() => (start ? go('homes') : setGuide(false))} />
      </section>
    );
  return (
    <section class="bb-money">
      <p class="bb-lede">
        <button type="button" class="bb-link" onClick={() => setGuide(true)}>
          {pick(['Gå gjennom økonomien steg for steg', 'Go through your finances step by step'])}
        </button>
      </p>
      <Buyers settings={settings} />
      <div class="bb-money-grid">
        <div class="bb-set-group">
          <h2 class="bb-serif">{t('financing')}</h2>
          {!rent && <p class="bb-muted">{t('financingHint')}</p>}
          <dl class="bb-set-list">
            {!rent && <Row label={settings.together ? pick(['Egenkapital, sammen', 'Equity, together']) : t('equity')} k="equity" x={x} why={why.equity(settings.loan?.ratePct, settings.loan?.years)}>
              {settings.together ? (
                kr(settings.household?.equity ?? settings.equity)
              ) : (
                <Editable label={t('equity')} value={settings.equity} format={(n) => kr(n)} onSave={(n) => n != null && set({ equity: n })} />
              )}
            </Row>}
            <Row
              label={settings.together ? pick(['Utbetalt i måneden, sammen', 'Take-home pay a month, together']) : pick(['Utbetalt i måneden', 'Take-home pay a month'])}
              hint={settings.together ? pick(['etter skatt, for dere begge', 'after tax, for both of you']) : pick(['lønna etter skatt, slik den kommer inn på kontoen', 'your pay after tax, as it reaches your account'])}
            >
              {settings.together ? (
                pay ? kr(pay) : ''
              ) : (
                <Editable label={pick(['Utbetalt i måneden', 'Take-home pay a month'])} value={settings.incomeMonthly} format={(n) => (n ? kr(n) : '')} onSave={(n) => set({ incomeMonthly: n ?? 0 })} />
              )}
            </Row>
          </dl>
          <div class="bb-money-pair">
            <dl class="bb-set-list">
              <Row
                label={pick(['Ønsker å ha igjen', 'Want left over'])}
                hint={rent ? pick(['når husleia er betalt', 'once the rent is paid']) : pick(['når lånet, felleskostnadene og kommunale avgifter er betalt', 'once the loan, shared costs and municipal fees are paid'])}
              >
                <Editable label={pick(['Ønsker å ha igjen', 'Want left over'])} value={want} format={(n) => (n ? kr(n) : '')} onSave={(n) => set({ leftMonthly: n ?? 0, budgetMonthly: 0 })} />
              </Row>
              <Row
                label={pick(['Til boligen', 'For the home'])}
                hint={rent ? pick(['det meste husleia kan være', 'the most the rent can be']) : pick(['lånet, felleskostnadene og kommunale avgifter, til sammen', 'the loan, shared costs and municipal fees, together'])}
              >
                <Editable
                  label={pick(['Til boligen', 'For the home'])}
                  value={pay ? home : settings.budgetMonthly}
                  format={(n) => (n ? kr(n) : '')}
                  onSave={(n) =>
                    // Without pay there's nothing to count back from: keep it as a budget until pay is given.
                    pay ? set({ leftMonthly: Math.max(0, pay - (n ?? 0)), budgetMonthly: 0 }) : set({ budgetMonthly: n ?? 0 })
                  }
                />
              </Row>
            </dl>
            {pay > 0 && want > 0 && (
              <div class="bb-money-split" aria-hidden="true">
                <MonthBar m={{ pay, bo: home, ned: 0, left: want, want, extra: 0, leftStress: want }} class="bb-mb--wide" />
                <div class="bb-money-split-legend bb-small bb-muted bb-num">
                  <span>{pick([`Til boligen ${amount(home)}`, `For the home ${amount(home)}`])}</span>
                  <span>{pick([`Igjen ${amount(want)}`, `Left ${amount(want)}`])}</span>
                </div>
              </div>
            )}
          </div>
          {askGross && (
            <dl class="bb-set-list bb-money-gross">
              <Row
                label={settings.together ? pick(['Inntekt i året før skatt, sammen', 'Yearly income before tax, together']) : pick(['Inntekt i året, før skatt', 'Yearly income, before tax'])}
                hint={pick([
                  'står på skattemeldingen. Uten beløpet fra banken bruker vi den til å anslå hva banken kan låne deg.',
                  'it’s on your tax return. Without the bank’s amount, we use it to estimate what the bank lends you.',
                  'står på skattemeldingen. Uten beløpet fra banken bruker vi den til å anslå hva banken kan låne dere.',
                ])}
              >
                {settings.together ? (
                  gross ? kr(gross) : ''
                ) : (
                  <Editable label={pick(['Inntekt i året, før skatt', 'Yearly income, before tax'])} value={settings.incomeYearly} format={(n) => (n ? kr(n) : '')} onSave={(n) => set({ incomeYearly: n ?? 0 })} />
                )}
              </Row>
            </dl>
          )}
        </div>
      </div>

      {!rent && (
        <div class="bb-money-offers" id="offers">
          <h2 class="bb-serif">{t('offers')}</h2>
          <Offers settings={settings} />
        </div>
      )}
    </section>
  );
}

function Row(props: { label: string; hint?: string; k?: ExplainKey; x?: Explainer; why?: string; children: preact.ComponentChildren }) {
  return (
    <div class="bb-set-row">
      <dt>
        {props.label}
        {props.k && props.x && <WhatIs k={props.k} label={props.label} x={props.x} />}
        {props.hint && <small>{props.hint}</small>}
      </dt>
      <dd>{props.children}</dd>
      {props.k && props.x && <ExplainNote k={props.k} x={props.x} why={props.why} />}
    </div>
  );
}
