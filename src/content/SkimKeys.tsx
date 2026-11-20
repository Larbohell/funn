import { X } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { resultsBox } from './finnChrome';

/** The small card that lists the keys while you browse results with them. */
export function SkimKeys(props: { seen: number; total: number; above?: boolean; onClose: () => void }) {
  const rows: [preact.ComponentChildren, string][] = [
    [<><kbd>J</kbd><kbd>K</kbd></>, t('skimNext')],
    [<kbd>{t('skimSpace')}</kbd>, t('skimLook')],
    [<kbd>O</kbd>, t('skimOpen')],
    [<kbd>L</kbd>, t('skimSave')],
    [<><kbd>X</kbd> · <kbd>Z</kbd></>, `${t('skimRuleOut')} · ${t('skimUndo')}`],
    [<><kbd>1</kbd>–<kbd>5</kbd></>, t('skimTag')],
    [<kbd>C</kbd>, t('skimCompare')],
    [<kbd>Esc</kbd>, t('skimStop')],
  ];
  // Over Finn's filter column, never over the ads beside it.
  const [left, setLeft] = useState<number>();
  useEffect(() => {
    const update = () => setLeft(resultsBox()?.left);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const pct = props.total ? Math.min(100, (props.seen / props.total) * 100) : 0;
  return (
    <aside class={`bb-keys${props.above ? ' bb-keys--above-tray' : ''}`} style={left != null ? { left: `${left}px` } : undefined} aria-label={t('skimTitle')}>
      <div class="bb-keys-head">
        <h2 class="bb-serif">{t('skimTitle')}</h2>
        <button type="button" class="bb-icon-btn bb-icon-btn--small" aria-label={t('close')} data-bb-tip-title={t('close')} data-bb-tip={t('tipSkimClose')} onClick={props.onClose}>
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
      {props.total > 0 && (
        <div class="bb-keys-progress">
          <p class="bb-small bb-muted">{t('skimProgress', { seen: props.seen, n: props.total })}</p>
          <div class="bb-keys-bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </aside>
  );
}
