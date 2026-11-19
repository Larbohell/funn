import { kr, pct } from '../lib/format';
import { t } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { Settings, TrackedListing } from '../lib/types';
import { Editable } from '../ui/components';
import { Offers } from './Offers';

/**
 * Your own numbers: what you bring to the purchase, what living costs you,
 * and the loan offers you have. All of it feeds the monthly cost of every
 * home, so it lives together and apart from the extension's settings.
 */
export function Money({ book, settings }: { book: Map<string, TrackedListing>; settings: Settings }) {
  const set = (p: Partial<Settings>) => saveSettings(p);
  return (
    <section class="bb-money">
      <p class="bb-lede">{t('moneyIntro')}</p>
      <div class="bb-money-grid">
        <div class="bb-set-group">
          <h2 class="bb-serif">{t('financing')}</h2>
          <p class="bb-muted">{t('financingHint')}</p>
          <dl class="bb-set-list">
            <Row label={t('equity')}>
              <Editable label={t('equity')} value={settings.equity} format={(n) => kr(n)} onSave={(n) => n != null && set({ equity: n })} />
            </Row>
            <Row label={t('rate')}>
              <Editable label={t('rate')} value={settings.ratePct} digits={2} format={(n) => pct(n, 2)} onSave={(n) => n != null && set({ ratePct: n })} />
            </Row>
            <Row label={t('term')}>
              <Editable label={t('term')} value={settings.years} format={(n) => `${n} ${t('years')}`} onSave={(n) => n && set({ years: n })} />
            </Row>
            <Row label={t('loanFee')}>
              <Editable label={t('loanFee')} value={settings.loanFeeMonthly} format={(n) => kr(n)} onSave={(n) => n != null && set({ loanFeeMonthly: n })} />
            </Row>
          </dl>
        </div>

        <div class="bb-set-group">
          <h2 class="bb-serif">{t('livingCosts')}</h2>
          <p class="bb-muted">{t('livingCostsHint')}</p>
          <dl class="bb-set-list">
            <Row label={t('buyExtras')} hint={t('extrasHintBuy')}>
              <Editable label={t('buyExtras')} value={settings.buyExtrasMonthly} format={(n) => kr(n)} onSave={(n) => n != null && set({ buyExtrasMonthly: n })} />
            </Row>
            <Row label={t('rentExtras')} hint={t('extrasHintRent')}>
              <Editable label={t('rentExtras')} value={settings.rentExtrasMonthly} format={(n) => kr(n)} onSave={(n) => n != null && set({ rentExtrasMonthly: n })} />
            </Row>
            <Row label={t('income')} hint={t('incomeHint')}>
              <Editable label={t('income')} value={settings.incomeMonthly} format={(n) => (n ? kr(n) : t('none'))} onSave={(n) => set({ incomeMonthly: n ?? 0 })} />
            </Row>
          </dl>
        </div>
      </div>

      <div class="bb-money-offers" id="offers">
        <h2 class="bb-serif">{t('offers')}</h2>
        <Offers book={book} settings={settings} />
      </div>
    </section>
  );
}

function Row(props: { label: string; hint?: string; children: preact.ComponentChildren }) {
  return (
    <div class="bb-set-row">
      <dt>
        {props.label}
        {props.hint && <small>{props.hint}</small>}
      </dt>
      <dd>{props.children}</dd>
    </div>
  );
}
