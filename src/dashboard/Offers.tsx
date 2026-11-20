import { Plus, Trash2 } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { monthlyCost } from '../lib/cost';
import { amount, kr, pct } from '../lib/format';
import { t } from '../lib/i18n';
import { annuityPayment, effectiveRate, totalCostOfCredit } from '../lib/loan';
import { DEFAULT_YEARS } from '../lib/defaults';
import { activeOffer, newOfferId } from '../lib/finance';
import { saveOffers } from '../lib/store';
import type { LoanOffer, Settings, TrackedListing } from '../lib/types';
import { Editable } from '../ui/components';
import { ExplainNote, useExplain, WhatIs } from '../ui/Explain';
import { pick, why, type ExplainKey } from '../lib/explain';
import { ExternalLink } from 'lucide-preact';
import { useOffers } from '../ui/state';
import { groupOf } from './Homes';

/** A sensible loan amount to compare with: the median loan among current homes for sale. */
/** Used until the book has a home for sale with a price. */
export const DEFAULT_LOAN = 3_000_000;

export function suggestedLoan(book: Map<string, TrackedListing>, settings: Settings): number {
  const loans = [...book.values()]
    .filter((l) => l.kind === 'buy' && groupOf(l) === 'current')
    .map((l) => monthlyCost('buy', l.facts, l.overrides, settings))
    .filter((c) => c.kind === 'buy' && c.price > 0)
    .map((c) => (c.kind === 'buy' ? c.loan : 0))
    .sort((a, b) => a - b);
  if (!loans.length) return DEFAULT_LOAN;
  return Math.round(loans[Math.floor(loans.length / 2)] / 10_000) * 10_000;
}

function hasPricedHome(book: Map<string, TrackedListing>): boolean {
  return [...book.values()].some((l) => l.kind === 'buy' && groupOf(l) === 'current' && (l.facts.askingPrice || l.overrides.price));
}

export function Offers(props: { book: Map<string, TrackedListing>; settings: Settings }) {
  const state = useOffers();
  const [draft, setDraft] = useState({ bank: '', rate: '', fee: '', setup: '', years: '' });
  const x = useExplain();
  if (!state) return null;

  const suggested = suggestedLoan(props.book, props.settings);
  const loan = state.amount || suggested;
  const offers = state.offers;

  const rows = offers.map((o) => {
    const monthly = annuityPayment(loan, o.ratePct, o.years) + o.feeMonthly;
    return {
      o,
      monthly,
      eff: effectiveRate(loan, o.ratePct, o.years, o.feeMonthly, o.setupFee),
      total: totalCostOfCredit(loan, o.ratePct, o.years, o.feeMonthly, o.setupFee),
    };
  });
  const cheapest = rows.length ? Math.min(...rows.map((r) => r.total)) : 0;
  const inUse = activeOffer(state);

  const ref = inUse ?? offers[0];
  const whyFor = (k: ExplainKey) =>
    k === 'nominalRate' ? why.rate(loan) : k === 'loanFee' && ref ? why.fee(ref.feeMonthly, ref.years) : k === 'term' && ref ? why.term(loan, ref.ratePct, ref.years) : undefined;
  const head = (k: ExplainKey, label: Parameters<typeof t>[0]) => (
    <th scope="col" class="bb-num-col">
      {t(label)}
      <WhatIs k={k} label={t(label)} x={x} />
    </th>
  );

  const update = (id: string, patch: Partial<LoanOffer>) =>
    saveOffers({ ...state, offers: offers.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

  const add = (e: Event) => {
    e.preventDefault();
    const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));
    const rate = num(draft.rate);
    if (!draft.bank.trim() || !Number.isFinite(rate) || rate <= 0) return;
    const offer: LoanOffer = {
      id: newOfferId(),
      bank: draft.bank.trim(),
      ratePct: rate,
      feeMonthly: num(draft.fee) || 0,
      setupFee: num(draft.setup) || 0,
      years: num(draft.years) || DEFAULT_YEARS,
    };
    // The first offer is the one in use until the user picks another.
    saveOffers({ ...state, offers: [...offers, offer], selected: inUse?.id ?? offer.id });
    setDraft({ bank: '', rate: '', fee: '', setup: '', years: '' });
  };

  return (
    <section class="bb-offers">
      <p class="bb-lede">{t('offersIntro')}</p>
      <p class="bb-fp">
        <a href={FINANSPORTALEN} target="_blank" rel="noopener">
          {pick(['Sammenlign boliglån hos Finansportalen', 'Compare mortgages at Finansportalen'])}
          <ExternalLink aria-hidden="true" />
        </a>
        <span class="bb-muted">
          {pick([
            ' Finansportalen drives av Forbrukerrådet, og alle bankene må melde inn prisene sine der. Mange andre «sammenlign lån»-sider får betalt av bankene eller selger kontaktinformasjonen din videre.',
            ' Finansportalen is run by the Norwegian Consumer Council, and every bank must report its prices there. Many other “compare loans” sites are paid by the banks or sell your contact details.',
          ])}
        </span>
      </p>
      <p class="bb-loan-amount">
        <span>{t('loanAmount')}</span>
        <WhatIs k="loanAmount" label={t('loanAmount')} x={x} />{' '}
        <span class="bb-serif bb-big">
          <Editable label={t('loanAmount')} value={loan} source={state.amount ? 'you' : undefined} onSave={(n) => saveOffers({ ...state, amount: n ?? 0 })} />
        </span>{' '}
        <span class="bb-small bb-muted">{state.amount ? t('sourceYou') : !hasPricedHome(props.book) ? t('amountExample') : t('amountFromBook')}</span>
      </p>
      <ExplainNote k="loanAmount" x={x} />

      <div class="bb-table-wrap">
        <table class="bb-table bb-offer-table">
          <thead>
            <tr>
              <th scope="col" class="bb-pick-col">
                <span class="bb-sr">{t('offerChosen')}</span>
              </th>
              <th scope="col">{t('bank')}</th>
              {head('nominalRate', 'nominalRate')}
              {head('loanFee', 'loanFee')}
              {head('setupFee', 'setupFee')}
              {head('term', 'term')}
              {head('monthlyPayment', 'monthlyPayment')}
              {head('effectiveRate', 'effectiveRate')}
              {head('totalCredit', 'totalCredit')}
              <th scope="col" class="bb-act-col">
                <span class="bb-sr">{t('actions')}</span>
              </th>
            </tr>
            {x.open && x.open !== 'loanAmount' && (
              <tr class="bb-explain-row">
                <td colSpan={10}>
                  <ExplainNote k={x.open} x={x} why={whyFor(x.open)} />
                </td>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} class="bb-none">
                  {t('noOffers')}
                </td>
              </tr>
            )}
            {rows
              .slice()
              .sort((a, b) => a.total - b.total)
              .map(({ o, monthly, eff, total }) => {
                const isCheapest = rows.length > 1 && total === cheapest;
                return (
                  <tr key={o.id} class={[isCheapest && 'is-best', inUse?.id === o.id && 'is-chosen'].filter(Boolean).join(' ') || undefined}>
                    <td class="bb-pick-col">
                      <label class="bb-pick" data-bb-tip={t(inUse?.id === o.id ? 'tipOfferChosen' : 'tipOfferChoose', { bank: o.bank })}>
                        <input
                          type="radio"
                          name="bb-offer"
                          checked={inUse?.id === o.id}
                          aria-label={t('chooseOffer', { bank: o.bank })}
                          onChange={() => saveOffers({ ...state, selected: o.id })}
                        />
                      </label>
                    </td>
                    <td>
                      <span class="bb-serif bb-bank">{o.bank}</span>
                    </td>
                    <td class="bb-num-col">
                      <Editable label={t('nominalRate')} value={o.ratePct} digits={2} format={(n) => pct(n, 2)} onSave={(n) => n && update(o.id, { ratePct: n })} />
                    </td>
                    <td class="bb-num-col">
                      <Editable label={t('loanFee')} value={o.feeMonthly} onSave={(n) => update(o.id, { feeMonthly: n ?? 0 })} />
                    </td>
                    <td class="bb-num-col">
                      <Editable label={t('setupFee')} value={o.setupFee} onSave={(n) => update(o.id, { setupFee: n ?? 0 })} />
                    </td>
                    <td class="bb-num-col">
                      <Editable label={t('term')} value={o.years} format={(n) => `${n} ${t('years')}`} onSave={(n) => n && update(o.id, { years: n })} />
                    </td>
                    <td class="bb-num-col">
                      <span class="bb-tip-dotted" data-bb-tip={t('tipOfferMonthly')}>{amount(Math.round(monthly))}</span>
                    </td>
                    <td class="bb-num-col">{pct(eff, 2)}</td>
                    <td class="bb-num-col">
                      <span class={isCheapest ? 'bb-best' : undefined} data-bb-tip={isCheapest ? t('cheapestOffer') : undefined}>
                        {amount(Math.round(total))}
                      </span>
                      {isCheapest && <span class="bb-sr">{t('cheapestOffer')}</span>}
                      {!isCheapest && rows.length > 1 && <span class="bb-vs">+{amount(Math.round(total - cheapest))}</span>}
                    </td>
                    <td class="bb-act-col">
                      <div class="bb-row-acts">
                        <button
                          type="button"
                          class="bb-icon-btn"
                          aria-label={t('removeOffer')}
                          data-bb-tip-title={t('removeOffer')}
                          data-bb-tip={t('tipRemoveOffer')}
                          onClick={() => {
                            const rest = offers.filter((x) => x.id !== o.id);
                            saveOffers({ ...state, offers: rest, selected: inUse?.id === o.id ? rest[0]?.id : state.selected });
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      <form class="bb-offer-form" onSubmit={add}>
        <h3 class="bb-h">{t('addOffer')}</h3>
        <div class="bb-fields">
          <Field label={t('bank')} hint={pick(['Banken, eller «Mitt anslag» om du gjetter', 'The bank, or “My estimate” if guessing'])} value={draft.bank} placeholder={t('bankPlaceholder')} onInput={(v) => setDraft({ ...draft, bank: v })} wide required />
          <Field label={`${t('nominalRate')} (%)`} hint={pick(['Står i tilbudet, før gebyrer', 'In the offer, before fees'])} value={draft.rate} placeholder={pick(['4,89', '4.89'])} onInput={(v) => setDraft({ ...draft, rate: v })} numeric required pattern="\s*\d+([.,]\d+)?\s*" />
          <Field label={`${t('loanFee')} (${pick(['kr', 'NOK'])})`} hint={pick(['Fast gebyr hver måned', 'Fixed fee each month'])} value={draft.fee} placeholder="50" onInput={(v) => setDraft({ ...draft, fee: v })} numeric />
          <Field label={`${t('setupFee')} (${pick(['kr', 'NOK'])})`} hint={pick(['Én gang, når lånet opprettes', 'Once, when the loan is set up'])} value={draft.setup} placeholder="0" onInput={(v) => setDraft({ ...draft, setup: v })} numeric />
          <Field label={`${t('term')} (${t('years')})`} hint={pick(['Hvor lenge du betaler ned', 'How long you pay it back'])} value={draft.years} placeholder={String(DEFAULT_YEARS)} onInput={(v) => setDraft({ ...draft, years: v })} numeric />
          <button type="submit" class="bb-btn bb-btn--primary">
            <Plus aria-hidden="true" />
            {t('add')}
          </button>
        </div>
      </form>
      {rows.length > 1 && <p class="bb-small bb-muted">{t('offersExplained', { amount: kr(loan) })}</p>}
    </section>
  );
}

/** Forbrukerrådet's comparison of every bank's mortgage prices. */
export const FINANSPORTALEN = 'https://www.finansportalen.no/bank/boliglan/';

function Field(props: { label: string; hint?: string; value: string; placeholder?: string; onInput: (v: string) => void; numeric?: boolean; wide?: boolean; required?: boolean; pattern?: string }) {
  return (
    <label class={`bb-field${props.wide ? ' bb-field--wide' : ''}`}>
      <span>{props.label}</span>
      <input
        class="bb-line-input"
        value={props.value}
        placeholder={props.placeholder}
        inputMode={props.numeric ? 'decimal' : undefined}
        required={props.required}
        pattern={props.pattern}
        onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
      />
      {props.hint && <small class="bb-field-hint">{props.hint}</small>}
    </label>
  );
}
