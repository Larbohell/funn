import { Check, Download, Plus, Trash2, Upload } from 'lucide-preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BRAND } from '../brand';
import { t } from '../lib/i18n';
import { clearAll, exportAll, importAll, putListing, saveSettings } from '../lib/store';
import type { Settings, TagColor, TagDef, TrackedListing } from '../lib/types';
import { TAG_COLORS, colorName, newTagId, tagLabel } from '../ui/components';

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
    a.download = `${BRAND.name.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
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
        <h2 class="bb-serif">{t('aimGroup')}</h2>
        <fieldset class="bb-choice">
          <legend class="bb-sr">{t('aimGroup')}</legend>
          {(['buy', 'rent'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="aim" checked={settings.aim === v} onChange={() => set({ aim: v })} />
              {t(v === 'buy' ? 'aimBuy' : 'aimRent')}
            </label>
          ))}
        </fieldset>
        <p class="bb-small bb-muted">{t('aimHint')}</p>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('tracking')}</h2>
        <label class="bb-check">
          <input type="checkbox" checked={settings.autoCheck} onChange={(e) => set({ autoCheck: (e.target as HTMLInputElement).checked, autoCheckAsked: true })} />
          {t('autoCheck')}
        </label>
        <p class="bb-small bb-muted">{t(settings.aim === 'rent' ? 'autoCheckHintRent' : 'autoCheckHint')}</p>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('keyboard')}</h2>
        <fieldset class="bb-choice">
          <legend>{t('skimKeysSetting')}</legend>
          {(['arrows', 'jk'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="skimKeys" checked={settings.skimKeys === v} onChange={() => set({ skimKeys: v })} />
              {t(v === 'arrows' ? 'skimKeysArrows' : 'skimKeysJk')}
            </label>
          ))}
        </fieldset>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('photosGroup')}</h2>
        <label class="bb-check">
          <input type="checkbox" checked={settings.photoViewer} onChange={(e) => set({ photoViewer: (e.target as HTMLInputElement).checked })} />
          {t('photoViewerSetting')}
        </label>
        <label class="bb-check">
          <input type="checkbox" checked={settings.twinPhotos === 'one'} onChange={(e) => set({ twinPhotos: (e.target as HTMLInputElement).checked ? 'one' : 'two' })} />
          {t('twinPhotosSetting')}
        </label>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('calendar')}</h2>
        <fieldset class="bb-choice">
          <legend>{t('calendarHow')}</legend>
          {(['ics', 'google', 'outlook', 'office'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="calendar" checked={settings.calendarLink === v} onChange={() => set({ calendarLink: v, calendarAsked: true })} />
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
          <NewTagRow tags={settings.tags} onCreate={(tag) => set({ tags: [...settings.tags, tag] })} />
        </ul>
      </div>

      <div class="bb-set-group">
        <h2 class="bb-serif">{t('theme')}</h2>
        <fieldset class="bb-choice">
          <legend class="bb-sr">{t('theme')}</legend>
          {(['system', 'light', 'dark'] as const).map((v) => (
            <label key={v}>
              <input type="radio" name="theme" checked={settings.theme === v} onChange={() => set({ theme: v })} />
              {t(v === 'system' ? 'themeSystem' : v === 'light' ? 'themeLight' : 'themeDark')}
            </label>
          ))}
        </fieldset>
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

/** The last row of the tag list: "+ Ny merkelapp", which opens into a name and a colour. */
function NewTagRow(props: { tags: TagDef[]; onCreate: (tag: TagDef) => void }) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [color, setColor] = useState<TagColor>('blue');
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (adding) input.current?.focus();
  }, [adding]);

  const close = () => {
    setLabel('');
    setAdding(false);
  };
  const create = () => {
    const l = label.trim();
    if (l && !props.tags.some((x) => tagLabel(x).toLowerCase() === l.toLowerCase())) {
      props.onCreate({ id: newTagId(l), label: l, color });
    }
    close();
  };

  if (!adding) {
    return (
      <li class="bb-tag-admin-new">
        <button type="button" class="bb-tag-add" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {t('newTag')}
        </button>
      </li>
    );
  }
  return (
    <li class="bb-tag-admin-new bb-tag-new">
      <input
        ref={input}
        value={label}
        placeholder={t('newTagPlaceholder')}
        aria-label={t('newTag')}
        maxLength={32}
        onInput={(e) => setLabel((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') create();
          if (e.key === 'Escape') close();
        }}
      />
      <span class="bb-swatches" role="radiogroup" aria-label={t('tagColor')}>
        {TAG_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            class="bb-swatch"
            data-color={c}
            role="radio"
            aria-checked={c === color}
            aria-pressed={c === color}
            aria-label={colorName(c)}
            data-bb-tip={colorName(c)}
            onClick={() => setColor(c)}
          />
        ))}
      </span>
      <button type="button" class="bb-icon-btn" aria-label={t('add')} onClick={create}>
        <Check />
      </button>
    </li>
  );
}
