import { Download, Trash2, Upload } from 'lucide-preact';
import { useRef, useState } from 'preact/hooks';
import { BRAND } from '../brand';
import { pick } from '../lib/explain';
import { t } from '../lib/i18n';
import { clearAll, exportAll, forgetOpened, importAll, putListing, saveSettings } from '../lib/store';
import type { Settings, TagColor, TrackedListing } from '../lib/types';
import { Editable, TAG_COLORS, colorName, tagLabel } from '../ui/components';
import { sqm } from '../lib/format';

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
      setMsg(n === 0 ? t('importDoneNone') : n === 1 ? t('importDoneOne') : t('importDone', { n }));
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
        <h2 class="bb-serif">{t('tracking')}</h2>
        <label class="bb-check">
          <input type="checkbox" checked={settings.autoCheck} onChange={(e) => set({ autoCheck: (e.target as HTMLInputElement).checked, autoCheckAsked: true })} />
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
        <fieldset class="bb-choice">
          <legend>{pick(['Merk boliger i søket', 'Mark homes in the search'])}</legend>
          <label class="bb-check">
            <input type="checkbox" checked={settings.markOverLimit} onChange={(e) => set({ markOverLimit: (e.target as HTMLInputElement).checked })} />
            {pick(['som koster mer enn du kan kjøpe for', 'that cost more than you can buy for'])}
          </label>
          <label class="bb-check">
            <input type="checkbox" checked={settings.markOverBudget} onChange={(e) => set({ markOverBudget: (e.target as HTMLInputElement).checked })} />
            {pick(['som koster mer i måneden enn budsjettet ditt', 'that cost more a month than your budget'])}
          </label>
          <label class="bb-check">
            <input type="checkbox" checked={settings.markPriceDrop} onChange={(e) => set({ markPriceDrop: (e.target as HTMLInputElement).checked })} />
            {pick(['som har gått ned i pris siden du fulgte dem', 'whose price dropped since you followed them'])}
          </label>
          <label class="bb-check">
            <input
              type="checkbox"
              checked={settings.markSeen}
              onChange={async (e) => {
                const on = (e.target as HTMLInputElement).checked;
                await set({ markSeen: on });
                if (!on) await forgetOpened();
              }}
            />
            {pick(['som du har åpnet før', 'that you have opened before'])}
          </label>
          <p class="bb-small bb-muted">
            {pick([
              'Inntekt, gjeld og budsjett fyller du inn under Økonomi. Hvert kort får høyst ett merke om pengene, og boliger som passer, får ikke noe. Hvilke annonser du har åpnet, lagres bare i nettleseren, og glemmes når du slår av det merket.',
              'Fill in your income, debt and budget under Finances. Each card gets at most one mark about money, and homes that fit get none. Which listings you opened is stored only in your browser, and forgotten when you turn that mark off.',
            ])}
          </p>
        </fieldset>
        <fieldset class="bb-choice">
          <legend>{t('wantLegend')}</legend>
          <dl class="bb-want">
            <div>
              <dt>{t('wantBedrooms')}</dt>
              <dd>
                <Editable label={t('wantBedrooms')} value={settings.wantBedrooms} format={(n) => (n ? String(n) : pick(['Ikke satt', 'Not set']))} onSave={(n) => set({ wantBedrooms: Math.max(0, Math.min(20, Math.round(n ?? 0))) })} />
              </dd>
            </div>
            <div>
              <dt>{t('wantArea')}</dt>
              <dd>
                <Editable label={t('wantArea')} value={settings.wantArea} format={(n) => (n ? sqm(n) : pick(['Ikke satt', 'Not set']))} onSave={(n) => set({ wantArea: Math.max(0, Math.min(2000, Math.round(n ?? 0))) })} />
              </dd>
            </div>
          </dl>
          <p class="bb-small bb-muted">{t('wantHint')}</p>
        </fieldset>
        <label class="bb-check">
          <input type="checkbox" checked={settings.keyboardSkim} onChange={(e) => set({ keyboardSkim: (e.target as HTMLInputElement).checked })} />
          {t('keyboardSkimSetting')}
        </label>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('listingPage')}</h2>
        <label class="bb-check">
          <input type="checkbox" checked={settings.photoViewer} onChange={(e) => set({ photoViewer: (e.target as HTMLInputElement).checked })} />
          {t('photoViewerSetting')}
        </label>
        <p class="bb-small bb-muted">{t('photoViewerHint')}</p>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('calendar')}</h2>
        <fieldset class="bb-choice">
          <legend>{t('calendarHow')}</legend>
          {(['ics', 'google', 'outlook', 'office'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="calendar" checked={settings.calendarLink === v} onChange={() => set({ calendarLink: v })} />
              {t(v === 'ics' ? 'calIcs' : v === 'google' ? 'calGoogle' : v === 'outlook' ? 'calOutlook' : 'calOffice')}
            </label>
          ))}
        </fieldset>
        {settings.calendarLink !== 'ics' && <p class="bb-small bb-muted">{t('calHint')}</p>}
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
                <span class="bb-muted bb-small">{used === 0 ? t('usedOnNone') : used === 1 ? t('usedOnOne') : t('usedOn', { n: used })}</span>
                <span class="bb-swatches">
                  {TAG_COLORS.map((c: TagColor) => (
                    <button
                      key={c}
                      type="button"
                      class="bb-swatch"
                      data-color={c}
                      aria-label={colorName(c)}
                      data-bb-tip={colorName(c)}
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
                    data-bb-tip-title={t('deleteTag')}
                    data-bb-tip={t('tipDeleteTag')}
                    onClick={() => (used === 0 || confirm(used === 1 ? t('deleteTagConfirmOne', { tag: tagLabel(tag) }) : t('deleteTagConfirm', { tag: tagLabel(tag), n: used }))) && deleteTag(tag.id)}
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
          {(['nb', 'en'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="lang" checked={settings.locale === v} onChange={() => set({ locale: v })} />
              {v === 'nb' ? 'Norsk bokmål' : 'English'}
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
