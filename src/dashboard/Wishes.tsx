import { pick } from '../lib/explain';
import { sqm } from '../lib/format';
import { t } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { Editable } from '../ui/components';

/**
 * What the user is looking for in a home. It is theirs, not a setting of the
 * extension, so it has its own tab. Search cards show how each home measures
 * up (the fit line).
 */
export function Wishes({ settings }: { settings: Settings }) {
  const set = (p: Partial<Settings>) => saveSettings(p);
  const notSet = pick(['Ikke satt', 'Not set']);
  return (
    <section class="bb-wishes">
      <div class="bb-set-group">
        <h2 class="bb-serif">{t('wantLegend')}</h2>
        <p class="bb-muted">{t('wantIntro')}</p>
        <dl class="bb-set-list">
          <div class="bb-set-row">
            <dt>
              {t('wantBedrooms')}
              <small>{t('wantBedroomsHint')}</small>
            </dt>
            <dd>
              <Editable
                label={t('wantBedrooms')}
                value={settings.wantBedrooms}
                format={(n) => (n ? String(n) : notSet)}
                onSave={(n) => set({ wantBedrooms: Math.max(0, Math.min(20, Math.round(n ?? 0))) })}
              />
            </dd>
          </div>
          <div class="bb-set-row">
            <dt>
              {t('wantArea')}
              <small>{t('wantAreaHint')}</small>
            </dt>
            <dd>
              <Editable
                label={t('wantArea')}
                value={settings.wantArea}
                format={(n) => (n ? sqm(n) : notSet)}
                onSave={(n) => set({ wantArea: Math.max(0, Math.min(2000, Math.round(n ?? 0))) })}
              />
            </dd>
          </div>
        </dl>
        <p class="bb-small bb-muted">{t('wantHint')}</p>
      </div>
      <div class="bb-set-group">
        <h2 class="bb-serif">{t('wantElsewhere')}</h2>
        <ul class="bb-wish-links">
          <li>
            <a href="#money">{t('money')}</a> {t('wantMoneyLine')}
          </li>
          <li>
            <a href="#map">{t('map')}</a> {t('wantMapLine')}
          </li>
        </ul>
      </div>
    </section>
  );
}
