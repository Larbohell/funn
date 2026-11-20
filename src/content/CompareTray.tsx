/**
 * The comparison tray on search pages: homes ticked on their cards, side by
 * side, from what the cards already show. "Open in the book" saves them and
 * opens the full Compare view there.
 */
import { Columns3, Undo2, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { monthlyCost, pricePerSqm } from '../lib/cost';
import { kr, sqm, weekdayTime } from '../lib/format';
import { t } from '../lib/i18n';
import type { ListingContext } from '../lib/store';
import type { Settings, TrackedListing } from '../lib/types';
import { upcoming } from '../lib/viewings';
import { safeImageUrl } from '../lib/sanitize';
import { dock, useAdUnder } from './ads';
import { resultsBox } from './finnChrome';

export const MAX_PICKS = 5;

export interface Pick {
  id: string;
  ctx: ListingContext;
  /** The card's first photo, on Finn's image server. */
  img?: string;
}

interface Row {
  label: string;
  values: (string | undefined)[];
  best: boolean[];
}

/** Which values are best: the lowest (or highest) when at least two differ. */
export function bestOf(values: (number | undefined)[], lowest: boolean): boolean[] {
  const known = values.filter((v): v is number => typeof v === 'number');
  if (known.length < 2 || known.every((v) => v === known[0])) return values.map(() => false);
  const b = lowest ? Math.min(...known) : Math.max(...known);
  return values.map((v) => v === b);
}

export function CompareTray(props: {
  picks: Pick[];
  book: Map<string, TrackedListing>;
  settings: Settings;
  full: boolean;
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
}) {
  const box = useTrayBox();
  const ref = useRef<HTMLElement>(null);
  const { picks, settings } = props;
  // Step down out of the way while one of Finn's ads passes behind the tray.
  const adUnder = useAdUnder(ref, [picks.length > 0]);
  // The quick look stops above the tray instead of covering its buttons.
  useEffect(() => (picks.length && ref.current ? dock(ref.current) : undefined), [picks.length > 0]);
  if (!picks.length) return null;

  const rows: Row[] = [];
  const data = picks.map((p) => {
    const l = props.book.get(p.id);
    const facts = l ? { ...l.facts, ...p.ctx.facts } : p.ctx.facts;
    const cost = monthlyCost(p.ctx.kind, facts, l?.overrides ?? {}, settings);
    // Price per m² needs only the price; the monthly cost needs a loan offer too.
    return { p, facts, cost: cost.incomplete ? undefined : cost, ppsqm: pricePerSqm(cost, facts) };
  });
  // Rounded as shown, so the best mark goes to the figure that reads lowest.
  const r100 = (v: number | undefined) => (v == null ? v : Math.round(v / 100) * 100);
  const monthly = data.map((d) => r100(d.cost?.monthly));
  const per = data.map((d) => r100(d.ppsqm));
  const area = data.map((d) => d.facts.area);
  rows.push({ label: t('rowMonthly'), values: monthly.map((m) => (m == null ? undefined : `≈ ${kr(m)}`)), best: bestOf(monthly, true) });
  rows.push({ label: t('rowPerSqm'), values: per.map((m) => (m == null ? undefined : kr(m))), best: bestOf(per, true) });
  rows.push({
    label: t('rowSize'),
    values: data.map((d) =>
      d.facts.area == null ? undefined : d.facts.bedrooms != null ? t(d.facts.bedrooms === 0 ? 'sizeLineNone' : d.facts.bedrooms === 1 ? 'sizeLineOne' : 'sizeLine', { area: sqm(d.facts.area), n: d.facts.bedrooms }) : sqm(d.facts.area),
    ),
    best: bestOf(area, false),
  });
  rows.push({
    label: t('rowViewing'),
    values: data.map((d) => {
      const v = upcoming(d.facts.viewings)[0];
      return v ? weekdayTime(v.start) : t('byAppointment');
    }),
    best: data.map(() => false),
  });
  // A row with nothing in any column (no finances yet, say) only adds noise.
  const shown = rows.filter((r) => r.values.some((v) => v != null));

  const one = picks.length === 1;
  return (
    <section ref={ref} class={`bb-tray${adUnder ? ' bb-tray--away' : ''}`} style={box} aria-label={t('compare')} aria-hidden={adUnder || undefined}>
      <div class="bb-tray-head">
        <h2 class="bb-serif">{one ? t('trayOne') : t('trayMany', { n: picks.length })}</h2>
        <p class="bb-small bb-muted">{props.full ? t('trayFull') : one ? t('trayOneHint') : t('trayHint')}</p>
        <div class="bb-tray-acts">
          <button type="button" class="bb-btn bb-btn--quiet bb-btn--small" data-bb-tip={t('tipTrayClear')} onClick={props.onClear}>
            <Undo2 aria-hidden="true" />
            {t('trayClear')}
          </button>
          <button type="button" class="bb-btn bb-btn--primary bb-btn--small" disabled={one} data-bb-tip={t('tipTrayOpen')} onClick={props.onOpen}>
            <Columns3 aria-hidden="true" />
            {t('trayOpen')}
          </button>
        </div>
      </div>
      <div class="bb-tray-scroll">
        <table class="bb-tray-table">
          <thead>
            <tr>
              <th scope="col" class="bb-sr">{t('compare')}</th>
              {data.map(({ p, facts }) => {
                const name = facts.address || facts.title || p.id;
                const img = safeImageUrl(p.img);
                return (
                  <th scope="col" key={p.id}>
                    <div class="bb-tray-home">
                      {img ? <img src={img} alt="" loading="lazy" /> : <span class="bb-tray-noimg" />}
                      <span class="bb-tray-name">
                        <a href={p.ctx.url} class="bb-serif">{name.replace(/, [^,]+$/, '')}</a>
                        {facts.askingPrice != null && <span class="bb-small bb-muted bb-num">{kr(facts.askingPrice)}</span>}
                        {facts.rentMonthly != null && facts.askingPrice == null && <span class="bb-small bb-muted bb-num">{kr(facts.rentMonthly)}</span>}
                      </span>
                      <button type="button" class="bb-icon-btn bb-icon-btn--small" aria-label={t('trayRemove', { address: name })} onClick={() => props.onRemove(p.id)}>
                        <X />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {r.values.map((v, i) => (
                  <td key={i} class="bb-num">
                    {v == null ? null : r.best[i] ? <span class="bb-best" data-bb-tip={t('tipBest')}>{v}</span> : v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Over Finn's results and filters, never over the ads beside them. */
function useTrayBox(): Record<string, string> {
  const [box, setBox] = useState<Record<string, string>>({ left: '16px', right: '16px' });
  useEffect(() => {
    const update = () => {
      const r = resultsBox();
      setBox(r ? { left: `${r.left}px`, width: `${r.width}px` } : { left: '8px', right: '8px' });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return box;
}
