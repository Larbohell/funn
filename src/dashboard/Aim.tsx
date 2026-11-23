import { House, KeyRound } from 'lucide-preact';
import { pick } from '../lib/explain';
import { countWord } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { ListingKind } from '../lib/types';

/** The two answers to "buying or renting?", as tiles: one click is the answer. */
export function AimTiles(props: { value?: ListingKind; onPick: (k: ListingKind) => void }) {
  return (
    <div class="bb-guide-tiles" role="group" aria-label={pick(['Kjøpe eller leie', 'Buy or rent'])}>
      <button type="button" class="bb-guide-tile" aria-pressed={props.value === 'buy'} data-bb-aim="buy" onClick={() => props.onPick('buy')}>
        <House aria-hidden="true" />
        {pick(['Kjøpe', 'Buy'])}
      </button>
      <button type="button" class="bb-guide-tile" aria-pressed={props.value === 'rent'} data-bb-aim="rent" onClick={() => props.onPick('rent')}>
        <KeyRound aria-hidden="true" />
        {pick(['Leie', 'Rent'])}
      </button>
    </div>
  );
}

/**
 * Asked once in Boliger, only when the saved homes don't tell: some for
 * sale and some for rent, and the walk-through in Finances not taken.
 */
export function AimAsk() {
  return (
    <section class="bb-aim-ask" aria-labelledby="bb-aim-ask-q">
      <h2 id="bb-aim-ask-q" class="bb-serif">
        {pick(['Skal du kjøpe eller leie?', 'Are you buying or renting?'])}
      </h2>
      <p class="bb-muted">
        {pick([
          'Du har lagret boliger både til salgs og til leie. Du kan bytte senere i innstillingene.',
          'You have saved homes both for sale and for rent. You can switch later in Settings.',
        ])}
      </p>
      <AimTiles onPick={(aim) => saveSettings({ aim })} />
    </section>
  );
}

/**
 * The homes saved the other way: one quiet line under the list, and while
 * they show, one line above them leading back.
 */
export function OtherKind(props: { kind: ListingKind; n: number; showing?: boolean; onToggle: () => void }) {
  const rent = props.kind === 'rent';
  const one = props.n === 1;
  const w = countWord(props.n);
  const text = props.showing
    ? rent
      ? pick([one ? 'Boligen til leie du har lagret.' : 'Boligene til leie du har lagret.', one ? 'The home for rent you saved.' : 'The homes for rent you saved.'])
      : pick([one ? 'Boligen til salgs du har lagret.' : 'Boligene til salgs du har lagret.', one ? 'The home for sale you saved.' : 'The homes for sale you saved.'])
    : rent
      ? pick([`Du har også lagret ${one ? 'én bolig' : `${w} boliger`} til leie.`, `You also saved ${one ? 'one home' : `${w} homes`} for rent.`])
      : pick([`Du har også lagret ${one ? 'én bolig' : `${w} boliger`} til salgs.`, `You also saved ${one ? 'one home' : `${w} homes`} for sale.`]);
  const link = props.showing
    ? rent
      ? pick(['Tilbake til boligene til salgs', 'Back to homes for sale'])
      : pick(['Tilbake til boligene til leie', 'Back to homes for rent'])
    : pick([one ? 'Vis den' : 'Vis dem', one ? 'Show it' : 'Show them']);
  return (
    <p class={`bb-other-kind bb-small bb-muted${props.showing ? ' bb-other-kind--top' : ''}`}>
      {text}{' '}
      <button type="button" class="bb-link" data-bb-other={props.showing ? 'back' : 'show'} onClick={props.onToggle}>
        {link}
      </button>
    </p>
  );
}
