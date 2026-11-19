import { listingUrl } from '../lib/finn/url';
import { finnImage } from '../lib/sanitize';
import { ExternalLink, X } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { monthlyCost, pricePerSqm, type MonthlyCost } from '../lib/cost';
import { amount, kr, sqm, weekdayTime } from '../lib/format';
import { t } from '../lib/i18n';
import type { ListingKind, Settings, TrackedListing } from '../lib/types';
import { nextViewing } from '../ui/calendar';
import { TagMarks } from '../ui/components';
import { go } from './App';

interface Col {
  l: TrackedListing;
  cost: MonthlyCost;
}

interface RowDef {
  label: string;
  value: (c: Col) => number | undefined;
  show?: (c: Col) => ComponentChildren;
  /** Which way is better; omitted rows get no marker. */
  better?: 'low' | 'high';
}

export function Compare(props: { book: Map<string, TrackedListing>; settings: Settings; ids: string[]; kind: ListingKind }) {
  const { settings } = props;
  const cols: Col[] = props.ids
    .map((id) => props.book.get(id))
    .filter((l): l is TrackedListing => !!l)
    .slice(0, 5)
    .map((l) => ({ l, cost: monthlyCost(l.kind, l.facts, l.overrides, settings) }));

  if (cols.length < 2) {
    return (
      <section class="bb-empty">
        <h2 class="bb-serif">{t('compare')}</h2>
        <p>{t('compareEmpty')}</p>
        <p>
          <a class="bb-btn bb-btn--primary" href="#homes">
            {t('backToHomes')}
          </a>
        </p>
      </section>
    );
  }

  const isRent = cols[0].l.kind === 'rent';
  const n = (v: number | undefined, fmt: (x: number) => string = (x) => amount(x)) => (v == null || !Number.isFinite(v) ? '–' : fmt(v));
  const buy = (c: Col) => (c.cost.kind === 'buy' ? c.cost : undefined);
  /** Monthly figures mean nothing without a price or rent. */
  const known = (c: Col, v: number | undefined) => (c.cost.incomplete ? undefined : v);
  const rent = (c: Col) => (c.cost.kind === 'rent' ? c.cost : undefined);

  const rows: RowDef[] = isRent
    ? [
        { label: t('rentLine'), value: (c) => known(c, rent(c)?.rent), better: 'low' },
        { label: t('deposit'), value: (c) => (rent(c)?.depositSource === 'missing' ? undefined : rent(c)?.deposit), better: 'low' },
        { label: t('colMonthly'), value: (c) => known(c, c.cost.monthly), better: 'low', show: (c) => <strong>{n(known(c, c.cost.monthly), (x) => kr(x, { round: 10 }))}</strong> },
        { label: t('upfront'), value: (c) => known(c, rent(c)?.upfront), better: 'low' },
        { label: t('area'), value: (c) => c.l.facts.area, better: 'high', show: (c) => n(c.l.facts.area, sqm) },
        { label: t('rentPerSqm'), value: (c) => pricePerSqm(c.cost, c.l.facts), better: 'low' },
        { label: t('bedrooms'), value: (c) => c.l.facts.bedrooms, better: 'high' },
        { label: t('availableFrom'), value: () => undefined, show: (c) => c.l.facts.availableFrom ?? '–' },
        { label: t('furnishing'), value: () => undefined, show: (c) => c.l.facts.furnishing ?? '–' },
        { label: t('pets'), value: () => undefined, show: (c) => (c.l.facts.petsAllowed == null ? '–' : t(c.l.facts.petsAllowed ? 'yes' : 'no')) },
      ]
    : [
        { label: t('expectedPrice'), value: (c) => known(c, buy(c)?.price), better: 'low' },
        { label: t('totalPrice'), value: (c) => c.l.facts.totalPrice, better: 'low' },
        { label: t('sharedDebt'), value: (c) => known(c, c.l.facts.sharedDebt ?? 0), better: 'low' },
        { label: t('colMonthly'), value: (c) => known(c, c.cost.monthly), better: 'low', show: (c) => <strong>{n(known(c, c.cost.monthly), (x) => kr(x, { round: 10 }))}</strong> },
        { label: t('afterTax'), value: (c) => known(c, buy(c)?.monthlyAfterTax), better: 'low' },
        { label: t('sharedCost'), value: (c) => (buy(c)?.shared.source === 'missing' ? undefined : buy(c)?.shared.amount), better: 'low' },
        { label: t('municipal'), value: (c) => (buy(c)?.municipal.source === 'missing' ? undefined : buy(c)?.municipal.amount), better: 'low' },
        { label: t('equityNeeded'), value: (c) => known(c, buy(c)?.equityNeeded), better: 'low' },
        { label: t('area'), value: (c) => c.l.facts.area, better: 'high', show: (c) => n(c.l.facts.area, sqm) },
        { label: t('pricePerSqm'), value: (c) => pricePerSqm(c.cost, c.l.facts), better: 'low' },
        { label: t('bedrooms'), value: (c) => c.l.facts.bedrooms, better: 'high' },
        { label: t('rooms'), value: (c) => c.l.facts.rooms, better: 'high' },
        { label: t('built'), value: (c) => c.l.facts.constructionYear, better: 'high', show: (c) => c.l.facts.constructionYear ?? '–' },
        { label: t('plotArea'), value: (c) => c.l.facts.plotArea, show: (c) => n(c.l.facts.plotArea, sqm) },
        { label: t('ownership'), value: () => undefined, show: (c) => c.l.facts.ownershipType ?? '–' },
        { label: t('energy'), value: () => undefined, show: (c) => c.l.facts.energyLabel ?? '–' },
      ];

  const best = (r: RowDef): number | undefined => {
    if (!r.better) return undefined;
    const vals = cols.map(r.value).filter((v): v is number => v != null && Number.isFinite(v) && v >= 0);
    if (vals.length < 2 || new Set(vals).size === 1) return undefined;
    return r.better === 'low' ? Math.min(...vals) : Math.max(...vals);
  };

  const remove = (id: string) => go('compare', cols.map((c) => c.l.id).filter((x) => x !== id));

  return (
    <section class="bb-compare">
      <div class="bb-table-wrap">
        <table class="bb-cmp" style={{ '--cols': cols.length } as any}>
          <thead>
            <tr>
              <th scope="col" class="bb-cmp-label" />
              {cols.map((c) => (
                <th scope="col" key={c.l.id} class="bb-cmp-head">
                  {finnImage(c.l.facts.imageUrl, 480) && (
                    <img
                      src={finnImage(c.l.facts.imageUrl, 480)}
                      srcset={`${finnImage(c.l.facts.imageUrl, 480)} 480w, ${finnImage(c.l.facts.imageUrl, 960)} 960w`}
                      sizes={`calc((100vw - 260px) / ${cols.length})`}
                      alt=""
                      class="bb-cmp-img"
                      decoding="async"
                    />
                  )}
                  <a href={listingUrl(c.l.id, c.l.url)} target="_blank" rel="noopener" class="bb-cmp-addr bb-serif">
                    {c.l.facts.address || c.l.facts.title || c.l.id}
                    <ExternalLink aria-hidden="true" />
                  </a>
                  <span class="bb-home-place">{[c.l.facts.localArea, c.l.facts.city].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')}</span>
                  <button type="button" class="bb-icon-btn bb-cmp-x" aria-label={t('remove')} title={t('remove')} onClick={() => remove(c.l.id)}>
                    <X />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const b = best(r);
              if (cols.every((c) => r.value(c) == null) && !r.show) return null;
              return (
                <tr key={r.label}>
                  <th scope="row" class="bb-cmp-label">
                    {r.label}
                  </th>
                  {cols.map((c) => {
                    const v = r.value(c);
                    const isBest = b != null && v === b;
                    return (
                      <td key={c.l.id} class="bb-num">
                        <span class={isBest ? 'bb-best' : undefined} title={isBest ? t('best') : undefined}>
                          {r.show ? r.show(c) : n(v)}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr>
              <th scope="row" class="bb-cmp-label">
                {t('nextViewing')}
              </th>
              {cols.map((c) => {
                const v = nextViewing(c.l.facts.viewings);
                return <td key={c.l.id}>{v ? weekdayTime(v.start) : '–'}</td>;
              })}
            </tr>
            <tr>
              <th scope="row" class="bb-cmp-label">
                {t('tags')}
              </th>
              {cols.map((c) => (
                <td key={c.l.id}>
                  <TagMarks ids={c.l.tags} tags={settings.tags} />
                </td>
              ))}
            </tr>
            <tr class="bb-cmp-notes">
              <th scope="row" class="bb-cmp-label">
                {t('note')}
              </th>
              {cols.map((c) => (
                <td key={c.l.id} class="bb-cmp-note">
                  {c.l.note || <span class="bb-muted">–</span>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p class="bb-small bb-muted">{t('bestExplained')}</p>
    </section>
  );
}
