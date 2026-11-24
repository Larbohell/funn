import { CircleCheck, TriangleAlert } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { MAX_DEPOSIT_MONTHS, monthlyCost, type CostSource, type MonthlyCost, type MunicipalParts } from '../lib/cost';
import { amount, kr, pct } from '../lib/format';
import { t, type StringKey } from '../lib/i18n';
import type { CostOverrides, ListingFacts, ListingKind, Settings } from '../lib/types';
import { openDashboard } from './actions';
import { Editable } from './components';
import { splitMonthly } from '../lib/finance';
import { meLabel, partnerLabel } from './names';
import { ExplainNote, useExplain, WhatIs, type Explainer } from './Explain';
import { why, type ExplainKey } from '../lib/explain';
import { afterTaxTip } from './afterTaxTip';
import { TIP } from './tips';

const SOURCE_KEY: Record<CostSource, StringKey> = {
  finn: 'sourceFinn',
  you: 'sourceYou',
  estimate: 'sourceEstimate',
  default: 'sourceDefault',
  missing: 'sourceMissing',
};

function Line(props: { label: string; hint?: ComponentChildren; k?: ExplainKey; x?: Explainer; why?: string; children: ComponentChildren }) {
  return (
    <>
      <span class="bb-l-label">
        {props.label}
        {props.k && props.x && <WhatIs k={props.k} label={props.label} x={props.x} />}
        {props.hint && <small>{props.hint}</small>}
      </span>
      <span class="bb-l-fill">
        <span class="bb-l-dots" aria-hidden="true" />
        <span class="bb-l-value">{props.children}</span>
      </span>
      {props.k && props.x && <ExplainNote k={props.k} x={props.x} why={props.why} class="bb-l-explain" />}
    </>
  );
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** "Du 9 840 · Kari 7 210" under the total, when buying together. */
function SplitLine({ settings, monthly, kind }: { settings: Settings; monthly: number; kind: 'buy' | 'rent' }) {
  const parts = splitMonthly(settings, monthly, { me: meLabel(), partner: partnerLabel() }, kind, 10);
  if (!parts) return null;
  return (
    <div class="bb-l-after">
      <span>{parts.map((p) => `${p.name} ${kr(p.amount)}`).join(' · ')}</span>
    </div>
  );
}

function Sub({ children }: { children: ComponentChildren }) {
  return <span class="bb-l-sub">{children}</span>;
}

export interface LedgerProps {
  kind: ListingKind;
  facts: ListingFacts;
  overrides: CostOverrides;
  settings: Settings;
  onOverride: (patch: Partial<CostOverrides>) => void;
  onSettings: (patch: Partial<Settings>) => void;
}

/**
 * What the municipal line holds: the property tax too, or only that, or
 * nothing because the listing says the shared costs already pay it.
 */
function municipalHint({ fees, estateTax }: MunicipalParts): string | undefined {
  if (fees === 'shared') return t(estateTax === 'own' ? 'municipalOnlyEstateTax' : 'municipalInShared');
  if (estateTax === 'shared') return t('municipalEstateTaxInShared');
  if (estateTax === 'own') return t(fees === 'own' ? 'municipalWithEstateTax' : 'municipalOnlyEstateTax');
  return undefined;
}

/** Sources only matter when they are not Finn's own numbers. */
const hint = (source: CostSource, extra?: string) => {
  // A missing figure already reads "mangler" itself, so the hint doesn't repeat it.
  const parts = [extra, source !== 'finn' && source !== 'missing' ? t(SOURCE_KEY[source]) : undefined].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
};

export function CostLedger(props: LedgerProps) {
  const cost = monthlyCost(props.kind, props.facts, props.overrides, props.settings);
  return cost.kind === 'buy' ? <BuyLedger {...props} cost={cost} /> : <RentLedger {...props} cost={cost} />;
}

function BuyLedger(props: LedgerProps & { cost: Extract<MonthlyCost, { kind: 'buy' }> }) {
  const { cost: c, settings: s, onOverride, onSettings } = props;
  const x = useExplain();
  return (
    <div>
      {c.missing === 'price' && <p class="bb-callout bb-callout--warn">{t('missingPrice')}</p>}
      <div class="bb-ledger">
        <Sub>{t('thePurchase')}</Sub>
        <Line k="expectedPrice" x={x} label={t('expectedPrice')} hint={c.priceSource === 'you' ? t('sourceYou') : t('askingPrice').toLowerCase()}>
          <Editable label={t('expectedPrice')} value={c.price} source={c.priceSource} onSave={(n) => onOverride({ price: n })} />
        </Line>
        <Line k="salesCosts" x={x} label={t('salesCosts')} hint={hint(c.salesCostsSource)}>
          <Editable label={t('salesCosts')} value={c.salesCosts} source={c.salesCostsSource} onSave={(n) => onOverride({ salesCosts: n })} />
        </Line>
        <Line k="equity" x={x} label={s.together ? t('equityTogether') : t('equity')} hint={t('sourceSettings')}>
          {s.together ? (
            // Both buyers' equity; each person's part is edited in Finances.
            `−${amount(s.household?.equity ?? s.equity)}`
          ) : (
            <Editable label={t('equity')} value={s.equity} format={(n) => `−${amount(n)}`} onSave={(n) => n != null && onSettings({ equity: n })} />
          )}
        </Line>
        <Line label={t('loan')}>{amount(c.loan)}</Line>

        <Sub>{t('everyMonth')}</Sub>
        {c.loanTerms ? (
          <>
            <Line
              k="loanPayment"
              x={x}
              why={why.rate(c.loan)}
              label={t('loanPayment')}
              hint={
                <button type="button" class="bb-link" data-bb-tip={t('changeOffer')} onClick={() => openDashboard('money')}>
                  {`${c.loanTerms.bank} · ${pct(c.loanTerms.ratePct, 2)} · ${amount(c.loanTerms.years)} ${t('years')}`}
                </button>
              }
            >
              {amount(c.loanPayment)}
            </Line>
            <Line k="loanFee" x={x} why={why.fee(c.loanTerms.feeMonthly, c.loanTerms.years)} label={t('loanFee')}>
              {amount(c.loanFee)}
            </Line>
          </>
        ) : (
          <Line label={t('loanPayment')} hint={t('sourceMissing')}>
            –
          </Line>
        )}
        <Line k="sharedCost" x={x} label={t('sharedCost')} hint={hint(c.shared.source)}>
          <Editable label={t('sharedCost')} value={c.shared.amount} source={c.shared.source} onSave={(n) => onOverride({ sharedCostMonthly: n })} />
        </Line>
        <Line k="municipal" x={x} label={t('municipal')} hint={hint(c.municipal.source, municipalHint(c.municipalParts))}>
          <Editable label={t('municipal')} value={c.municipal.amount} source={c.municipal.source} onSave={(n) => onOverride({ municipalMonthly: n })} />
        </Line>
        <div class="bb-l-total">
          <span class="bb-l-total-label">{t('monthlyShort')}</span>
          <span class="bb-l-total-value">{c.incomplete ? '–' : kr(c.monthly, { round: 10 })}</span>
        </div>
        <div class="bb-l-after">
          <span>
            {t('afterTax')}
            <WhatIs k="afterTax" label={t('afterTax')} x={x} />
          </span>
          {c.incomplete ? (
            <span class="bb-num">–</span>
          ) : (
            <AfterTaxFigure cost={c} together={s.together} />
          )}
        </div>
        <ExplainNote k="afterTax" x={x} why={c.incomplete ? undefined : why.afterTax(c, s.together)} class="bb-l-explain" />
        {!c.incomplete && <SplitLine settings={props.settings} monthly={c.monthly} kind="buy" />}
      </div>
      {/* Only about an equity the user gave; the example says nothing either way. */}
      {!c.incomplete && s.equitySet &&
        (c.equityShortfall > 0 ? (
          <p class="bb-callout bb-callout--warn">
            <TriangleAlert aria-hidden="true" />
            <span>
              {t(s.together ? 'equityShortTogether' : 'equityShort', { amount: kr(c.equityShortfall) })}
              <br />
              <span class="bb-muted">{t('equityRuleExplained', { amount: kr(c.equityNeeded) })}</span>
              <WhatIs k="equityNeeded" label={t('equityNeeded')} x={x} />
              <ExplainNote k="equityNeeded" x={x} />
            </span>
          </p>
        ) : (
          <p class="bb-callout bb-callout--good">
            <CircleCheck aria-hidden="true" />
            <span>{t(s.together ? 'equityOkTogether' : 'equityOk')}</span>
          </p>
        ))}
    </div>
  );
}

function RentLedger(props: LedgerProps & { cost: Extract<MonthlyCost, { kind: 'rent' }> }) {
  const { cost: c, facts, onOverride } = props;
  const x = useExplain();
  return (
    <div>
      {c.incomplete && <p class="bb-callout bb-callout--warn">{t('missingRent')}</p>}
      <div class="bb-ledger">
        <Sub>{t('everyMonth')}</Sub>
        <Line label={t('rentLine')} hint={facts.rentIncludes && c.rentSource !== 'you' ? `${t('rentIncludes')}: ${clip(facts.rentIncludes, 80)}` : hint(c.rentSource)}>
          <Editable label={t('rentLine')} value={c.rent} source={c.rentSource} onSave={(n) => onOverride({ rentMonthly: n })} />
        </Line>
        <div class="bb-l-total">
          <span class="bb-l-total-label">{t('monthlyShort')}</span>
          <span class="bb-l-total-value">{c.incomplete ? '–' : kr(c.monthly, { round: 10 })}</span>
        </div>
        {!c.incomplete && <SplitLine settings={props.settings} monthly={c.monthly} kind="rent" />}
        <Sub>{t('movingIn')}</Sub>
        <Line label={t('deposit')} hint={c.depositMonths ? t('depositMonths', { n: amount(c.depositMonths, c.depositMonths % 1 ? 1 : 0) }) : hint(c.depositSource)}>
          <Editable label={t('deposit')} value={c.deposit} source={c.depositSource} onSave={(n) => onOverride({ deposit: n })} />
        </Line>
        <Line label={t('upfront')} hint={t('upfrontHint')}>
          {amount(c.upfront)}
        </Line>
      </div>
      {c.depositMonths != null && c.depositMonths > MAX_DEPOSIT_MONTHS && (
        <p class="bb-callout bb-callout--warn">
          <TriangleAlert aria-hidden="true" />
          <span>{t('depositTooHigh')}</span>
        </p>
      )}
    </div>
  );
}

/** The after-tax total, with the sums behind it in a hover note. */
function AfterTaxFigure({ cost, together }: { cost: Extract<MonthlyCost, { kind: 'buy' }>; together: boolean }) {
  const tip = afterTaxTip(cost, together);
  const has = !!tip[TIP];
  return (
    <span class={`bb-num${has ? ' bb-tip-dotted' : ''}`} tabIndex={has ? 0 : undefined} {...tip}>
      {kr(cost.monthlyAfterTax, { round: 10 })}
    </span>
  );
}
