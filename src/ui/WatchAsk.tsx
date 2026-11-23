import { saveSettings } from '../lib/store';
import { t } from '../lib/i18n';
import { useSettings } from './state';
import type { ListingKind } from '../lib/types';

/**
 * Asked once, the first time a home goes into the book: should we
 * re-read saved homes on Finn now and then, to notice price changes and
 * sales? Nothing is checked in the background until the user says yes.
 * "band" sits inside the panel or the book; "toast" floats at the bottom of
 * a search page, like the other short messages there.
 */
export function WatchAsk(props: { variant: 'band' | 'toast'; kind?: ListingKind; onAnswered?: (message: string) => void }) {
  const answer = (yes: boolean) => {
    saveSettings({ autoCheck: yes, autoCheckAsked: true });
    props.onAnswered?.(t(yes ? 'watchYesDone' : 'watchNoDone'));
  };
  const toast = props.variant === 'toast';
  // On Finn the home being saved says what to watch; in the book, the aim does.
  const aim = useSettings()?.aim;
  const q = t((props.kind ?? (aim === 'rent' ? 'rent' : 'buy')) === 'rent' ? 'watchAskRent' : 'watchAsk');
  return (
    <div class={toast ? 'bb-watch-ask bb-watch-ask--toast' : 'bb-watch-ask'} role="group" aria-label={q} data-bb-watch-ask="">
      <p>{q}</p>
      <div class="bb-watch-ask-btns">
        <button type="button" class={toast ? undefined : 'bb-btn bb-btn--pen bb-btn--small'} data-bb-watch="yes" data-bb-tip={t('watchAskHint')} onClick={() => answer(true)}>
          {t('watchYes')}
        </button>
        <button type="button" class={toast ? undefined : 'bb-btn bb-btn--quiet bb-btn--small'} data-bb-watch="no" onClick={() => answer(false)}>
          {t('watchNo')}
        </button>
      </div>
    </div>
  );
}
