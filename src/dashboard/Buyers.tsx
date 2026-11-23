import { FileSignature } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { pick } from '../lib/explain';
import { household, myShare } from '../lib/finance';
import { amount, kr, pct } from '../lib/format';
import { saveSettings } from '../lib/store';
import type { Buyer, Settings } from '../lib/types';
import { Editable } from '../ui/components';
import { meLabel, partnerLabel } from '../ui/names';


type NumField = 'equity' | 'incomeMonthly';

/**
 * "Hvem kjøper?": alone (the default, exactly as simple as before) or
 * together, with one column per person, the ownership share and how the
 * monthly cost is split.
 */
export function Buyers({ settings }: { settings: Settings }) {
  const set = (p: Partial<Settings>) => saveSettings(p);
  const setPartner = (p: Partial<Buyer>) => set({ partner: { ...settings.partner, ...p } });
  const me = settings.myName || meLabel();
  const other = settings.partner.name || partnerLabel();
  const hh = household(settings);
  const share = myShare(settings);

  // Income is only asked for when it decides who pays what.
  const byIncome = settings.payBy === 'income' || settings.rentPayBy === 'income';
  const rows: [NumField, string, string?][] = [
    ['equity', pick(['Egenkapital', 'Equity'])],
    ...(byIncome ? [['incomeMonthly', pick(['Utbetalt i måneden', 'Paid each month']), pick(['etter skatt', 'after tax'])] as [NumField, string, string]] : []),
  ];
  // Nothing entered shows as a blank line to fill in.
  const fmt = (n: number) => (n ? kr(n) : '');

  return (
    <section class="bb-buyers" aria-labelledby="bb-buyers-h">
      <h2 id="bb-buyers-h" class="bb-serif">
        {pick(['Alene eller sammen?', 'On your own or together?'])}
      </h2>
      <fieldset class="bb-choice bb-choice--inline">
        <legend class="bb-sr">{pick(['Kjøper eller leier du sammen med noen?', 'Are you buying or renting with someone?'])}</legend>
        <label>
          <input type="radio" name="together" checked={!settings.together} onChange={() => set({ together: false })} />
          {pick(['Jeg kjøper eller leier alene', 'I’m buying or renting on my own'])}
        </label>
        <label>
          <input type="radio" name="together" checked={settings.together} onChange={() => set({ together: true })} />
          {pick(['Vi er to som kjøper eller leier', 'Two of us are buying or renting'])}
        </label>
      </fieldset>

      {settings.together && (
        <>
          <div class="bb-table-wrap">
            <table class="bb-table bb-people">
              <thead>
                <tr>
                  <th scope="col">
                    <span class="bb-sr">{pick(['Hva', 'What'])}</span>
                  </th>
                  <th scope="col" class="bb-num-col">
                    <NameInput value={settings.myName} placeholder={meLabel()} label={pick(['Ditt navn', 'Your name'])} onSave={(v) => set({ myName: v })} />
                  </th>
                  <th scope="col" class="bb-num-col">
                    <NameInput value={settings.partner.name} placeholder={partnerLabel()} label={pick(['Navnet til den andre', 'The other buyer’s name'])} onSave={(v) => setPartner({ name: v })} />
                  </th>
                  <th scope="col" class="bb-num-col">{pick(['Sammen', 'Together'])}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([f, label, hint]) => (
                  <tr key={f}>
                    <th scope="row">
                      {label}
                      {hint && <small>{hint}</small>}
                    </th>
                    <td class="bb-num-col">
                      <Editable label={`${label}, ${me}`} value={settings[f]} format={fmt} onSave={(n) => set({ [f]: n ?? 0 } as Partial<Settings>)} />
                    </td>
                    <td class="bb-num-col">
                      <Editable label={`${label}, ${other}`} value={settings.partner[f]} format={fmt} onSave={(n) => setPartner({ [f]: n ?? 0 })} />
                    </td>
                    <td class="bb-num-col bb-people-sum">{hh[f] ? amount(hh[f]) : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div class="bb-split">
            <div class="bb-split-own">
              <label for="bb-own">{pick(['Hvem eier hvor mye', 'Who owns how much'])}</label>
              <input
                id="bb-own"
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.ownershipPct}
                aria-valuetext={`${me} ${settings.ownershipPct} %, ${other} ${100 - settings.ownershipPct} %`}
                onChange={(e) => set({ ownershipPct: Number((e.target as HTMLInputElement).value) })}
              />
              <span class="bb-num">
                {me} {settings.ownershipPct} % · {other} {100 - settings.ownershipPct} %
              </span>
            </div>
            <fieldset class="bb-choice">
              <legend>{pick(['Når dere kjøper, deles månedskostnaden', 'When you buy, the monthly cost is split'])}</legend>
              {(['ownership', 'income', 'equal'] as const).map((v) => (
                <label key={v}>
                  <input type="radio" name="payBy" checked={settings.payBy === v} onChange={() => set({ payBy: v })} />
                  {v === 'ownership'
                    ? pick(['etter eierandel', 'by ownership share'])
                    : v === 'income'
                      ? pick(['etter inntekt', 'by income'])
                      : pick(['likt', 'equally'])}
                </label>
              ))}
            </fieldset>
            <fieldset class="bb-choice">
              <legend>{pick(['Når dere leier, deles husleien', 'When you rent, the rent is split'])}</legend>
              {(['income', 'equal'] as const).map((v) => (
                <label key={v}>
                  <input type="radio" name="rentPayBy" checked={settings.rentPayBy === v} onChange={() => set({ rentPayBy: v })} />
                  {v === 'income' ? pick(['etter inntekt', 'by income']) : pick(['likt', 'equally'])}
                </label>
              ))}
            </fieldset>
          </div>
          <p class="bb-explain">
            {splitSentence(settings, me, other, share)}{' '}
            {pick(['Det vanlige er at den som legger inn mer egenkapital, eier mer.', 'Usually whoever puts in more equity owns more.'])}
          </p>
          <p class="bb-deal-entry">
            <a class="bb-link" href="#agreement">
              <FileSignature aria-hidden="true" />
              {pick(['Lag en samboeravtale for boligen dere kjøpte', 'Make a cohabitation agreement for the home you bought'])}
            </a>
          </p>
        </>
      )}
    </section>
  );
}

function splitSentence(s: Settings, me: string, other: string, share: number): string {
  const diff = s.equity - s.partner.equity;
  const p = (n: number) => pct(n, 0).replace(' ', '\u00a0');
  // Mid-sentence, the stand-in names ("Du", "Den andre") are not capitalised.
  const mid = (name: string, typed: string) => (typed ? name : name.toLowerCase());
  const pays = `${mid(me, s.myName)} ${p(share * 100)}, ${mid(other, s.partner.name)} ${p((1 - share) * 100)}`;
  const equityLine =
    Math.abs(diff) >= 10_000
      ? pick([
          `${diff > 0 ? me : other} legger inn ${kr(Math.abs(diff))} mer i egenkapital. `,
          `${diff > 0 ? me : other} puts in ${kr(Math.abs(diff))} more equity. `,
        ])
      : '';
  return equityLine + pick([`Når dere kjøper, betaler ${pays} hver måned.`, `When you buy, each month: ${pays}.`]);
}

function NameInput(props: { value: string; placeholder: string; label: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(props.value);
  return (
    <input
      class="bb-line-input bb-name-input"
      value={v}
      placeholder={props.placeholder}
      aria-label={props.label}
      maxLength={40}
      onInput={(e) => setV((e.target as HTMLInputElement).value)}
      onBlur={() => v.trim() !== props.value && props.onSave(v.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
