import { Download, Trash2, Upload } from 'lucide-preact';
import { useRef, useState } from 'preact/hooks';
import { BRAND } from '../brand';
import { amount, pct } from '../lib/format';
import { t } from '../lib/i18n';
import { clearAll, exportAll, importAll, putListing, saveSettings } from '../lib/store';
import type { Settings, TagColor, TrackedListing } from '../lib/types';
import { Editable, TAG_COLORS, tagLabel } from '../ui/components';

export function SettingsView({ book, settings }: { book: Map<string, TrackedListing>; settings: Settings }) {
  const [msg, setMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Settings>) => saveSettings(p);

  const download = async () => {
    const data = await exportAll(BRAND.name);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${BRAND.slug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const restore = async (f: File) => {
    try {
      // A real backup is a few hundred kB; refuse anything absurd before parsing it.
      if (f.size > 20 * 1024 * 1024) throw new Error('too large');
      const n = await importAll(JSON.parse(await f.text()));
      setMsg(t('importDone', { n }));
    } catch {
      setMsg(t('importFailed'));
    }
  };

  const deleteTag = async (id: string) => {
    for (const l of book.values()) if (l.tags.includes(id)) await putListing({ ...l, tags: l.tags.filter((x) => x !== id) });
    await set({ tags: settings.tags.filter((x) => x.id !== id) });
  };

  return (
    <section class="bb-settings">
      <div class="bb-set-group">
        <h2 class="bb-serif">{t('financing')}</h2>
        <p class="bb-muted">{t('financingHint')}</p>
        <dl class="bb-set-list">
          <Row label={t('equity')}>
            <Editable label={t('equity')} value={settings.equity} format={(n) => `${amount(n)} kr`} onSave={(n) => n != null && set({ equity: n })} />
          </Row>
          <Row label={t('rate')}>
            <Editable label={t('rate')} value={settings.ratePct} digits={2} format={(n) => pct(n, 2)} onSave={(n) => n != null && set({ ratePct: n })} />
          </Row>
          <Row label={t('term')}>
            <Editable label={t('term')} value={settings.years} format={(n) => `${n} ${t('years')}`} onSave={(n) => n && set({ years: n })} />
          </Row>
          <Row label={t('loanFee')}>
            <Editable label={t('loanFee')} value={settings.loanFeeMonthly} format={(n) => `${amount(n)} kr`} onSave={(n) => n != null && set({ loanFeeMonthly: n })} />
          </Row>
        </dl>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('livingCosts')}</h2>
        <dl class="bb-set-list">
          <Row label={t('buyExtras')} hint={t('extrasHintBuy')}>
            <Editable label={t('buyExtras')} value={settings.buyExtrasMonthly} format={(n) => `${amount(n)} kr`} onSave={(n) => n != null && set({ buyExtrasMonthly: n })} />
          </Row>
          <Row label={t('rentExtras')} hint={t('extrasHintRent')}>
            <Editable label={t('rentExtras')} value={settings.rentExtrasMonthly} format={(n) => `${amount(n)} kr`} onSave={(n) => n != null && set({ rentExtrasMonthly: n })} />
          </Row>
          <Row label={t('income')} hint={t('incomeHint')}>
            <Editable label={t('income')} value={settings.incomeMonthly} format={(n) => (n ? `${amount(n)} kr` : t('none'))} onSave={(n) => set({ incomeMonthly: n ?? 0 })} />
          </Row>
        </dl>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('tracking')}</h2>
        <label class="bb-check">
          <input type="checkbox" checked={settings.autoCheck} onChange={(e) => set({ autoCheck: (e.target as HTMLInputElement).checked })} />
          {t('autoCheck')}
        </label>
        <p class="bb-small bb-muted">{t('autoCheckHint')}</p>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('searchResults')}</h2>
        <fieldset class="bb-choice">
          <legend>{t('struckInResults')}</legend>
          {(['collapse', 'hide'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="struck" checked={settings.rejectedInResults === v} onChange={() => set({ rejectedInResults: v })} />
              {t(v === 'collapse' ? 'struckCollapse' : 'struckHide')}
            </label>
          ))}
        </fieldset>
        <label class="bb-check">
          <input type="checkbox" checked={settings.showCardCost} onChange={(e) => set({ showCardCost: (e.target as HTMLInputElement).checked })} />
          {t('showCardCost')}
        </label>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('tags')}</h2>
        <ul class="bb-tag-admin">
          {settings.tags.map((tag) => {
            const used = [...book.values()].filter((l) => l.tags.includes(tag.id)).length;
            return (
              <li key={tag.id}>
                <span class="bb-mark" data-color={tag.color}>
                  {tagLabel(tag)}
                </span>
                <span class="bb-muted bb-small">{t('usedOn', { n: used })}</span>
                <span class="bb-swatches">
                  {TAG_COLORS.map((c: TagColor) => (
                    <button
                      key={c}
                      type="button"
                      class="bb-swatch"
                      data-color={c}
                      aria-label={c}
                      aria-pressed={tag.color === c}
                      onClick={() => set({ tags: settings.tags.map((x) => (x.id === tag.id ? { ...x, color: c } : x)) })}
                    />
                  ))}
                </span>
                {!tag.builtIn && (
                  <button
                    type="button"
                    class="bb-icon-btn"
                    aria-label={t('deleteTag')}
                    title={t('deleteTag')}
                    onClick={() => (used === 0 || confirm(t('deleteTagConfirm', { tag: tagLabel(tag), n: used }))) && deleteTag(tag.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p class="bb-small bb-muted">{t('tagsHint')}</p>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('language')}</h2>
        <fieldset class="bb-choice">
          <legend class="bb-sr">{t('language')}</legend>
          {(['auto', 'nb', 'en'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="lang" checked={settings.locale === v} onChange={() => set({ locale: v })} />
              {v === 'auto' ? t('languageAuto') : v === 'nb' ? 'Norsk bokmål' : 'English'}
            </label>
          ))}
        </fieldset>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('yourData')}</h2>
        <p class="bb-muted">{t('yourDataHint')}</p>
        <div class="bb-row bb-wrap">
          <button type="button" class="bb-btn bb-btn--quiet bb-btn--outline" onClick={download}>
            <Download aria-hidden="true" />
            {t('exportData')}
          </button>
          <button type="button" class="bb-btn bb-btn--quiet bb-btn--outline" onClick={() => file.current?.click()}>
            <Upload aria-hidden="true" />
            {t('importData')}
          </button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) restore(f);
            (e.target as HTMLInputElement).value = '';
          }} />
          {confirmClear ? (
            <span class="bb-confirm">
              {t('clearConfirm')}{' '}
              <button type="button" class="bb-btn bb-btn--pen-solid bb-btn--small" onClick={() => clearAll().then(() => setConfirmClear(false))}>
                {t('clearData')}
              </button>
              <button type="button" class="bb-btn bb-btn--quiet bb-btn--small" onClick={() => setConfirmClear(false)}>
                {t('cancel')}
              </button>
            </span>
          ) : (
            <button type="button" class="bb-btn bb-btn--pen" onClick={() => setConfirmClear(true)}>
              {t('clearData')}
            </button>
          )}
        </div>
        {msg && <p role="status">{msg}</p>}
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
