import { Keyboard, X } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { resultsBox } from './finnChrome';

/**
 * The key card on search pages. It sits in the column right of the results
 * (over Finn's right-hand ad column, which Lars okayed to overlap; nothing
 * there is hidden or removed), so it never meets the quick look on the left
 * or the comparison tray below the results. Folded, it is a small tab.
 */
export function SkimKeys(props: { open: boolean; jk: boolean; seen: number; total: number; trayOpen: boolean; onToggle: (open: boolean) => void }) {
  const place = useRightColumn();
  if (!props.open || !place.wide) {
    return (
      <button
        type="button"
        class={`bb-keys-tab${props.trayOpen && !place.wide ? ' bb-keys-tab--above-tray' : ''}`}
        style={place.tabStyle}
        data-bb-tip={t(props.jk ? 'tipKeysOpenTabJk' : 'tipKeysOpenTab')}
        onClick={() => props.onToggle(true)}
      >
        <Keyboard aria-hidden="true" />
        {t('keysOpenTab')}
        <kbd>?</kbd>
      </button>
    );
  }
  const rows: [preact.ComponentChildren, string][] = [
    [props.jk ? <><kbd>J</kbd><kbd>K</kbd></> : <><kbd aria-label={t('keyDown')}>↓</kbd><kbd aria-label={t('keyUp')}>↑</kbd></>, t('skimNext')],
    [<><kbd aria-label={t('keyLeft')}>←</kbd><kbd aria-label={t('keyRight')}>→</kbd></>, t('skimPhotos')],
    [<kbd>{t('skimSpace')}</kbd>, t('skimLook')],
    [<kbd>L</kbd>, t('skimSave')],
    [<kbd>C</kbd>, t('skimCompare')],
    [<><kbd>1</kbd>–<kbd>5</kbd></>, t('skimTag')],
    [<kbd>Enter</kbd>, t('skimOpen')],
    [<kbd>X</kbd>, t('skimRuleOut')],
    [<><kbd>{onMac() ? '⌘' : 'Ctrl'}</kbd><kbd>Z</kbd></>, t('skimUndo')],
    [<kbd>Esc</kbd>, t('skimStop')],
  ];
  const pct = props.total ? Math.min(100, (props.seen / props.total) * 100) : 0;
  return (
    <aside class="bb-keys" style={place.style} aria-label={t('skimTitle')}>
      <div class="bb-keys-head">
        <h2 class="bb-serif">{t('skimTitle')}</h2>
        <button type="button" class="bb-icon-btn bb-icon-btn--small" aria-label={t('close')} onClick={() => props.onToggle(false)}>
          <X />
        </button>
      </div>
      <dl class="bb-keys-list">
        {rows.map(([k, label], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
      {props.seen > 0 && props.total > 0 && (
        <div class="bb-keys-progress">
          <p class="bb-small bb-muted">{t('skimProgress', { n: props.seen, total: props.total })}</p>
          <div class="bb-keys-bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </aside>
  );
}

/** Undo is Cmd+Z on a Mac and Ctrl+Z elsewhere (plain Z works too). */
function onMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad/i.test(nav.userAgentData?.platform || navigator.platform || navigator.userAgent);
}

/** Right of Finn's results, when the window is wide enough to have room there. */
type Place = { wide: boolean; style?: Record<string, string>; tabStyle?: Record<string, string> };
function useRightColumn(): Place {
  const [place, setPlace] = useState<Place>({ wide: false });
  useEffect(() => {
    const update = () => {
      const r = resultsBox();
      const left = r ? r.right + 16 : 0;
      const width = Math.min(250, window.innerWidth - left - 12);
      // Folded, the tab keeps its own small width and lines up with the
      // card's right edge.
      const right = window.innerWidth - left - width;
      setPlace(
        r && width >= 200
          ? { wide: true, style: { left: `${left}px`, width: `${width}px` }, tabStyle: { right: `${right}px` } }
          : { wide: false },
      );
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return place;
}
