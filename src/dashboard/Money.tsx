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
              label={pick(['Budsjett i måneden', 'Monthly budget'])}
              hint={rent ? pick(['det meste du vil bruke på husleie', 'the most you want to spend on rent', 'det meste dere vil bruke på husleie']) : pick(['det meste du vil bruke på boligen', 'the most you want to spend on the home', 'det meste dere vil bruke på boligen'])}
              k={rent ? undefined : 'budget'}
              x={x}
            >
              <Editable label={pick(['Budsjett i måneden', 'Monthly budget'])} value={settings.budgetMonthly} format={(n) => (n ? kr(n) : '')} onSave={(n) => set({ budgetMonthly: n ?? 0 })} />
            </Row>
          </dl>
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
