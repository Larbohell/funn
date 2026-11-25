import { Plus, Trash2 } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { amount, kr, parseInput, pct } from '../lib/format';
import { NumberInput } from '../ui/NumberInput';
import { t } from '../lib/i18n';
import { DEFAULT_YEARS } from '../lib/defaults';
import { activeOffer, canBorrow, compareOffers, newOfferId, offerAmount } from '../lib/finance';
import { saveOffers } from '../lib/store';
import type { LoanOffer, Settings } from '../lib/types';
import { Editable } from '../ui/components';
import { Help } from '../ui/Explain';
import { pick, why, type ExplainKey } from '../lib/explain';
import { ExternalLink } from 'lucide-preact';
import { useOffers } from '../ui/state';

export function Offers(props: { settings: Settings }) {
  const state = useOffers();
  const [draft, setDraft] = useState({ bank: '', amount: '', rate: '', fee: '', setup: '', years: '' });
  if (!state) return null;

  // What the bank lends you: the chosen offer's amount, else the general one.
  const loan = canBorrow(state);
  const offers = state.offers;

  // Cheapest first: lowest effective rate, each offer on its own amount (see compareOffers).
  const rows = compareOffers((o) => offerAmount(state, o), offers);
  const inUse = activeOffer(state);
  // The headline edits the chosen offer's amount once there is an offer.
  const saveLoan = (n: number | undefined) => (inUse ? update(inUse.id, { amount: n || undefined }) : saveOffers({ ...state, amount: n ?? 0 }));
  const loanSource = inUse?.amount ? t('amountFromOffer', { bank: inUse.bank }) : state.amount ? t('sourceYou') : t('amountExample');

  const ref = inUse ?? offers[0];
  const whyFor = (k: ExplainKey) =>
    k === 'nominalRate' ? why.rate(loan) : k === 'loanFee' && ref ? why.fee(ref.feeMonthly, ref.years) : k === 'term' && ref ? why.term(loan, ref.ratePct, ref.years) : undefined;
  const head = (k: ExplainKey, label: Parameters<typeof t>[0]) => (
    <th scope="col" class="bb-num-col">
      {t(label)}
      <Help k={k} label={t(label)} why={whyFor(k)} />
    </th>
  );

  const update = (id: string, patch: Partial<LoanOffer>) =>
    saveOffers({ ...state, offers: offers.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

  const add = (e: Event) => {
    e.preventDefault();
    const num = (s: string) => parseInput(s) ?? NaN;
    const rate = num(draft.rate);
    if (!draft.bank.trim() || !Number.isFinite(rate) || rate <= 0) return;
    const offer: LoanOffer = {
      id: newOfferId(),
      bank: draft.bank.trim(),
      ...(num(draft.amount) > 0 ? { amount: num(draft.amount) } : {}),
      ratePct: rate,
      feeMonthly: num(draft.fee) || 0,
      setupFee: num(draft.setup) || 0,
      years: num(draft.years) || DEFAULT_YEARS,
    };
    // The first offer is the one in use until the user picks another.
    saveOffers({ ...state, offers: [...offers, offer], selected: inUse?.id ?? offer.id });
    setDraft({ bank: '', amount: '', rate: '', fee: '', setup: '', years: '' });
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
            ' Finansportalen drives av Forbrukerrådet, og alle bankene må melde inn prisene sine der.',
            ' Finansportalen is run by the Norwegian Consumer Council, and every bank must report its prices there.',
          ])}
        </span>
      </p>
      <p class="bb-loan-amount">
        <span>{t('loanAmount')}</span>
        <Help k="loanAmount" label={t('loanAmount')} />{' '}
        <span class="bb-serif bb-big">
          <Editable label={t('loanAmount')} value={loan} source={inUse?.amount || state.amount ? 'you' : undefined} onSave={saveLoan} />
        </span>{' '}
        <span class="bb-small bb-muted">{loanSource}</span>
      </p>

      <div class="bb-table-wrap">
        <table class="bb-table bb-offer-table">
          <thead>
            <tr>
              <th scope="col" class="bb-pick-col">
                <span class="bb-sr">{t('offerChosen')}</span>
              </th>
              <th scope="col">{t('bank')}</th>
              <th scope="col" class="bb-num-col">{t('offerAmount')}</th>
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
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} class="bb-none">
                  {t('noOffers')}
                </td>
              </tr>
            )}
            {rows.map(({ o, amount: lends, monthly, eff, total, best: isBest, more }) => (
                  <tr key={o.id} class={[isBest && 'is-best', inUse?.id === o.id && 'is-chosen'].filter(Boolean).join(' ') || undefined}>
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
                      <Editable label={t('offerAmount')} value={lends} source={o.amount ? 'you' : undefined} onSave={(n) => update(o.id, { amount: n || undefined })} />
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
                    <td class="bb-num-col">
                      <span class={isBest ? 'bb-best' : undefined} data-bb-tip={isBest ? t('cheapestOffer') : undefined}>
                        {pct(eff, 2)}
                      </span>
                      {isBest && <span class="bb-sr">{t('cheapestOffer')}</span>}
                    </td>
                    <td class="bb-num-col">
                      {amount(Math.round(total))}
                      {more > 0 && <span class="bb-vs">+{amount(more)}</span>}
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
              ))}
          </tbody>
        </table>
      </div>

      <form class="bb-offer-form" onSubmit={add}>
        <h3 class="bb-h">{t('addOffer')}</h3>
        <div class="bb-fields">
          <Field label={t('bank')} hint={pick(['Banken, eller «Mitt anslag» om du gjetter', 'The bank, or “My estimate” if guessing', 'Banken, eller «Mitt anslag» om dere gjetter'])} value={draft.bank} placeholder={t('bankPlaceholder')} onInput={(v) => setDraft({ ...draft, bank: v })} wide required />
          <Field label={`${t('offerAmount')} (${pick(['kr', 'NOK'])})`} hint={pick(['Det banken vil låne deg', 'What the bank will lend you', 'Det banken vil låne dere'])} value={draft.amount} placeholder={amount(loan)} onInput={(v) => setDraft({ ...draft, amount: v })} numeric />
          <Field label={`${t('nominalRate')} (%)`} hint={pick(['Står i tilbudet, før gebyrer', 'In the offer, before fees'])} value={draft.rate} placeholder={pick(['4,89', '4.89'])} onInput={(v) => setDraft({ ...draft, rate: v })} numeric decimals={2} required pattern="\s*\d+([.,]\d+)?\s*" />
          <Field label={`${t('loanFee')} (${pick(['kr', 'NOK'])})`} hint={pick(['Fast gebyr hver måned', 'Fixed fee each month'])} value={draft.fee} placeholder="50" onInput={(v) => setDraft({ ...draft, fee: v })} numeric />
          <Field label={`${t('setupFee')} (${pick(['kr', 'NOK'])})`} hint={pick(['Én gang, når lånet opprettes', 'Once, when the loan is set up'])} value={draft.setup} placeholder="0" onInput={(v) => setDraft({ ...draft, setup: v })} numeric />
          <Field label={`${t('term')} (${t('years')})`} value={draft.years} placeholder={String(DEFAULT_YEARS)} onInput={(v) => setDraft({ ...draft, years: v })} numeric />
          <button type="submit" class="bb-btn bb-btn--primary">
            <Plus aria-hidden="true" />
            {t('add')}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Forbrukerrådet's comparison of every bank's mortgage prices. */
export const FINANSPORTALEN = 'https://www.finansportalen.no/bank/boliglan/';

function Field(props: { label: string; hint?: string; value: string; placeholder?: string; onInput: (v: string) => void; numeric?: boolean; decimals?: number; wide?: boolean; required?: boolean; pattern?: string }) {
  return (
    <label class={`bb-field${props.wide ? ' bb-field--wide' : ''}`}>
      <span>{props.label}</span>
      {props.numeric ? (
        <NumberInput class="bb-line-input" value={props.value} placeholder={props.placeholder} decimals={props.decimals} required={props.required} pattern={props.pattern} onText={props.onInput} />
      ) : (
        <input
          class="bb-line-input"
          value={props.value}
          placeholder={props.placeholder}
          required={props.required}
          pattern={props.pattern}
          onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
        />
      )}
      {props.hint && <small class="bb-field-hint">{props.hint}</small>}
    </label>
  );
}
