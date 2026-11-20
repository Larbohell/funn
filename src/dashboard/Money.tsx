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
import { Afford } from './Afford';
import { Buyers } from './Buyers';
import { Guide } from './Guide';
import { Offers } from './Offers';

/**
 * Your own numbers: what you bring to the purchase, what living costs you,
 * and the loan offers you have. All of it feeds the monthly cost of every
 * home, so it lives together and apart from the extension's settings.
 */
export function Money({ book, settings }: { book: Map<string, TrackedListing>; settings: Settings }) {
  const set = (p: Partial<Settings>) => saveSettings(p);
  const x = useExplain();
  const offers = useOffers();
  const [guide, setGuide] = useState<boolean>();
  // First visit: walk through it, unless there is already an offer to go on.
  // Decided once, so answering the offer question doesn't close the guide.
  useEffect(() => {
    if (guide === undefined && offers) setGuide(!settings.guideDone && offers.offers.length === 0);
  }, [offers]);
  const showGuide = !!guide;
  return (
    <section class="bb-money">
      {showGuide && offers ? (
        <Guide settings={settings} offers={offers} onClose={() => setGuide(false)} />
      ) : (
        <p class="bb-lede">
          {t('moneyIntro')}{' '}
          <button type="button" class="bb-link" onClick={() => setGuide(true)}>
            {pick(['Gå gjennom det steg for steg', 'Go through it step by step'])}
          </button>
        </p>
      )}
      <Buyers settings={settings} />
      <div class="bb-money-grid">
        <div class="bb-set-group">
          <h2 class="bb-serif">{t('financing')}</h2>
          <p class="bb-muted">{t('financingHint')}</p>
          <dl class="bb-set-list">
            <Row label={settings.together ? pick(['Egenkapital, sammen', 'Equity, together']) : t('equity')} k="equity" x={x} why={why.equity(settings.loan?.ratePct, settings.loan?.years)}>
              {settings.together ? (
                kr(settings.household?.equity ?? settings.equity)
              ) : (
                <Editable label={t('equity')} value={settings.equity} format={(n) => kr(n)} onSave={(n) => n != null && set({ equity: n })} />
              )}
            </Row>
          </dl>
        </div>

        <div class="bb-set-group">
          <h2 class="bb-serif">{t('livingCosts')}</h2>
          <p class="bb-muted">{t('livingCostsHint')}</p>
          <dl class="bb-set-list">
            <Row label={t('buyExtras')} hint={t('extrasHintBuy')} k="buyExtras" x={x}>
              <Editable label={t('buyExtras')} value={settings.buyExtrasMonthly} format={(n) => kr(n)} onSave={(n) => n != null && set({ buyExtrasMonthly: n })} />
            </Row>
            <Row label={t('rentExtras')} hint={t('extrasHintRent')} k="rentExtras" x={x}>
              <Editable label={t('rentExtras')} value={settings.rentExtrasMonthly} format={(n) => kr(n)} onSave={(n) => n != null && set({ rentExtrasMonthly: n })} />
            </Row>
            <Row label={pick(['Budsjett i måneden', 'Monthly budget'])} hint={pick(['det meste du vil bruke på boligen', 'the most you want to spend on the home'])} k="budget" x={x}>
              <Editable
                label={pick(['Budsjett i måneden', 'Monthly budget'])}
                value={settings.budgetMonthly}
                format={(n) => (n ? kr(n) : pick(['Ikke satt', 'Not set']))}
                onSave={(n) => set({ budgetMonthly: n ?? 0 })}
              />
            </Row>
            {!settings.together && (
              <Row label={t('income')} hint={t('incomeHint')} k="income" x={x}>
                <Editable label={t('income')} value={settings.incomeMonthly} format={(n) => (n ? kr(n) : t('none'))} onSave={(n) => set({ incomeMonthly: n ?? 0 })} />
              </Row>
            )}
          </dl>
        </div>
      </div>

      <Afford settings={settings} />

      <div class="bb-money-offers" id="offers">
        <h2 class="bb-serif">{t('offers')}</h2>
        <Offers book={book} settings={settings} />
      </div>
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
