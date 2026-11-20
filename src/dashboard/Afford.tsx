import { ExternalLink, Search } from 'lucide-preact';
import { pick } from '../lib/explain';
import { amount, kr, pct } from '../lib/format';
import { affordability, finnSearchUpTo, LENDING_RULES } from '../lib/lending';
import { saveSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { Editable } from '../ui/components';
import { ExplainNote, useExplain, WhatIs } from '../ui/Explain';

const mill = (n: number) => {
  const m = Math.floor(n / 100_000) / 10;
  const v = amount(m, Number.isInteger(m) ? 0 : 1);
  return pick([`${v}\u00a0mill.`, `${v}\u00a0million`]);
};
/** End a sentence without doubling the abbreviation's full stop. */
const end = (s: string) => (s.endsWith('.') ? s : `${s}.`);

/**
 * "Hva kan du kjøpe for?": the ceiling banks work to under the lending rules,
 * shown as a ledger so nothing is magic, with the rules' year and source.
 */
export function Afford({ settings }: { settings: Settings }) {
  const x = useExplain();
  const hh = settings.household ?? settings;
  const a = affordability({
    equity: hh.equity,
    grossIncomeYearly: hh.grossIncomeYearly,
    otherDebt: hh.otherDebt,
    ratePct: settings.loan?.ratePct,
    years: settings.loan?.years,
  });
  const set = (p: Partial<Settings>) => saveSettings(p);
  // Norwegian says "dere" when two people buy together; English "you" covers both.
  const we = settings.together;
  const nb = (alone: string, together: string) => (we ? together : alone);
  const sameCeiling = a && a.coop - a.freehold < 50_000;
  const since = new Date(LENDING_RULES.since);
  const sinceText = since.toLocaleDateString(pick(['nb-NO', 'en-GB']), { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <section class="bb-afford" aria-labelledby="bb-afford-h">
      <h2 id="bb-afford-h" class="bb-serif">
        {pick([nb('Hva kan du kjøpe for?', 'Hva kan dere kjøpe for?'), 'What can you afford?'])}
      </h2>
      <p class="bb-muted">
        {pick([
          nb('Bankene følger de samme reglene for hvor mye de kan låne ut. Med inntekten og gjelden din kan vi regne ut omtrent hvor grensen går.', 'Bankene følger de samme reglene for hvor mye de kan låne ut. Med inntektene og gjelden deres kan vi regne ut omtrent hvor grensen går.'),
          'Banks follow the same rules on how much they may lend. With your income and debt we can work out roughly where your limit is.',
        ])}
      </p>
      <div class="bb-afford-grid">
        <div>
        {settings.together ? (
          <p class="bb-explain">
            {pick([
              'Når dere kjøper sammen, teller begge inntektene og all gjelden dere har. Tallene fyller dere inn under «Alene eller sammen?» øverst.',
              'When you buy together, both incomes and all your debt count. Fill them in under “On your own or together?” at the top.',
            ])}
          </p>
        ) : (
        <dl class="bb-set-list">
          <div class="bb-set-row">
            <dt>
              {pick(['Brutto årsinntekt', 'Gross yearly income'])}
              <WhatIs k="grossIncome" label={pick(['Brutto årsinntekt', 'Gross yearly income'])} x={x} />
              <small>{pick(['før skatt', 'before tax'])}</small>
            </dt>
            <dd>
              <Editable
                label={pick(['Brutto årsinntekt', 'Gross yearly income'])}
                value={settings.grossIncomeYearly}
                format={(n) => (n ? kr(n) : pick(['Fyll inn', 'Fill in']))}
                onSave={(n) => set({ grossIncomeYearly: n ?? 0 })}
              />
            </dd>
            <ExplainNote k="grossIncome" x={x} />
          </div>
          <div class="bb-set-row">
            <dt>
              {pick(['Gjeld du har fra før', 'Debt you already have'])}
              <WhatIs k="otherDebt" label={pick(['Gjeld du har fra før', 'Debt you already have'])} x={x} />
              <small>{pick(['studielån, billån, kredittkort', 'student loan, car loan, credit cards'])}</small>
            </dt>
            <dd>
              <Editable
                label={pick(['Gjeld du har fra før', 'Debt you already have'])}
                value={settings.otherDebt}
                format={(n) => (n ? kr(n) : pick(['Ingen', 'None']))}
                onSave={(n) => set({ otherDebt: n ?? 0 })}
              />
            </dd>
            <ExplainNote k="otherDebt" x={x} />
          </div>
        </dl>
        )}
          <p class="bb-small bb-muted bb-afford-src">
            {pick([
              `Etter utlånsforskriften, med reglene som gjelder fra ${sinceText}: lånet kan være høyst 90 % av boligens verdi, samlet gjeld høyst fem ganger brutto årsinntekt, og du må tåle ${LENDING_RULES.stressAddPct} prosentpoeng høyere rente (minst ${LENDING_RULES.stressMinPct} %). Bankene kan gjøre unntak for noen få lån. Finanstilsynet passer på at bankene følger reglene.`,
              `Under the Norwegian lending rules (utlånsforskriften) in force from ${sinceText}: the loan can be at most 90 % of the home’s value, total debt at most five times gross yearly income, and you must cope with a rate ${LENDING_RULES.stressAddPct} percentage points higher (at least ${LENDING_RULES.stressMinPct} %). Banks may make exceptions for a few loans. Finanstilsynet checks that banks follow the rules.`,
            ])}{' '}
            <a href={LENDING_RULES.lovdata} target="_blank" rel="noopener">
              {pick(['Forskriften på Lovdata', 'The regulation on Lovdata'])}
              <ExternalLink aria-hidden="true" />
            </a>
            {' · '}
            <a href={LENDING_RULES.finanstilsynet} target="_blank" rel="noopener">
              {pick(['Finanstilsynets veiledning', 'Finanstilsynet’s guidance'])}
              <ExternalLink aria-hidden="true" />
            </a>
          </p>
        </div>

        {!a ? (
          <p class="bb-afford-empty bb-explain">
            {pick([
              'Fyll inn brutto årsinntekt, så viser vi hvor mye du trolig kan låne og hvilken totalpris du kan se etter på Finn.',
              'Fill in your gross yearly income, and we’ll show roughly how much you can borrow and what total price to look for on Finn.',
            ])}
          </p>
        ) : (
          <div class="bb-afford-result">
            <p class="bb-afford-answer bb-serif">
              {sameCeiling
                ? pick([
                    end(`${nb('Du', 'Dere')} kan trolig kjøpe en bolig med totalpris opptil ${mill(a.freehold)}`),
                    end(`You can likely buy a home with a total price up to ${mill(a.freehold)}`),
                  ])
                : pick([
                    end(`${nb('Du', 'Dere')} kan trolig kjøpe en selveierbolig med totalpris opptil ${mill(a.freehold)}, eller i borettslag opptil ${mill(a.coop)}`),
                    end(`You can likely buy a freehold home with a total price up to ${mill(a.freehold)}, or a co-op home up to ${mill(a.coop)}`),
                  ])}
            </p>
            <div class="bb-ledger">
              <Row label={pick([nb('Fem ganger inntekten din', 'Fem ganger inntekten deres'), 'Five times your income'])} value={amount(a.debtCap)} />
              {hh.otherDebt > 0 && <Row label={pick([nb('Gjeld du har fra før', 'Gjeld dere har fra før'), 'Debt you already have'])} value={`−${amount(hh.otherDebt)}`} />}
              <Row label={pick([nb('Du kan låne opptil', 'Dere kan låne opptil'), 'You can borrow up to'])} value={amount(a.loanCap)} strong />
              <Row label={pick(['Egenkapital', 'Equity'])} value={`+${amount(hh.equity)}`} />
              <Row label={pick([nb('Inntekten din holder til', 'Inntekten deres holder til'), 'Your income stretches to'])} value={amount(Math.floor(a.byIncome / 10_000) * 10_000)} />
              <Row
                label={pick([nb('Egenkapitalen din holder til', 'Egenkapitalen deres holder til'), 'Your equity stretches to'])}
                hint={pick(['10 % av prisen pluss omkostninger, selveier', '10 % of the price plus purchase costs, freehold'])}
                value={amount(Math.floor(a.byEquityFreehold / 10_000) * 10_000)}
              />
            </div>
            <p class="bb-small">
              {a.limitedBy === 'equity'
                ? pick([
                    `Det er egenkapitalen ${nb('din', 'deres')} som setter grensen for ${nb('deg', 'dere')}. Mer egenkapital, eller en bolig i borettslag uten dokumentavgift, gir ${nb('deg', 'dere')} mer å gå på.`,
                    'For you, it’s your equity that sets the limit. More equity, or a co-op home without stamp duty, gives you more room.',
                  ])
                : pick([`Det er inntekten ${nb('din', 'deres')} som setter grensen for ${nb('deg', 'dere')}.`, 'For you, it’s your income that sets the limit.'])}{' '}
              {a.loan > 0 &&
                pick([
                  `Banken sjekker også at ${nb('du', 'dere')} tåler en rente på ${pct(a.stressRatePct, 1)}: da blir et lån på ${kr(Math.round(a.loan / 10_000) * 10_000)} om lag ${kr(Math.round(a.stressMonthly / 100) * 100)} i måneden, og ${nb('du', 'dere')} må ha nok igjen til å leve. Har ${nb('du', 'dere')} høye faste utgifter, kan grensen bli lavere.`,
                  `The bank also checks you could pay at ${pct(a.stressRatePct, 1)}: a loan of ${kr(Math.round(a.loan / 10_000) * 10_000)} would then cost about ${kr(Math.round(a.stressMonthly / 100) * 100)} a month, with enough left to live on. If you have high fixed costs, your limit can be lower.`,
                ])}
            </p>
            <p>
              <a class="bb-btn bb-btn--quiet bb-btn--outline" href={finnSearchUpTo(a.freehold)} target="_blank" rel="noopener">
                <Search aria-hidden="true" />
                {pick([`Vis boliger opptil ${mill(a.freehold)} på Finn`, `Show homes up to ${mill(a.freehold)} on Finn`])}
              </a>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function Row(props: { label: string; hint?: string; value: string; strong?: boolean }) {
  return (
    <>
      <span class="bb-l-label">
        {props.strong ? <strong>{props.label}</strong> : props.label}
        {props.hint && <small>{props.hint}</small>}
      </span>
      <span class="bb-l-dots" aria-hidden="true" />
      <span class="bb-l-value">{props.strong ? <strong>{props.value}</strong> : props.value}</span>
    </>
  );
}

