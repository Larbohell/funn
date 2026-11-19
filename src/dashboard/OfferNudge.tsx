import { Landmark } from 'lucide-preact';
import { t } from '../lib/i18n';
import { go } from './App';

/** Shown where monthly costs would be, until the user has a loan offer. */
export function OfferNudge() {
  return (
    <div class="bb-nudge bb-nudge--book" role="note">
      <p>{t('needsOffer')}</p>
      <button type="button" class="bb-btn bb-btn--primary bb-btn--small" onClick={() => go('money')}>
        <Landmark aria-hidden="true" />
        {t('addOfferCta')}
      </button>
    </div>
  );
}
