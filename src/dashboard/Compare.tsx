import { listingUrl } from '../lib/finn/url';
import { finnImage, safeLinkUrl } from '../lib/sanitize';
import { ExternalLink, FileText, House, KeyRound, X } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { coverImage } from '../ui/actions';
import { readCondition } from '../lib/finn/condition';
import { LISTING_TEXT_WARNINGS } from '../lib/flags';
import { FinnPhoto, GalleryDialog } from '../ui/Gallery';
import { Fragment, type ComponentChildren } from 'preact';
import { monthlyCost, pricePerSqm, type MonthlyCost } from '../lib/cost';
import { amount, kr, placeLine, sqm, weekdayTime } from '../lib/format';
import { t } from '../lib/i18n';
import type { ListingKind, Settings, TrackedListing } from '../lib/types';
import { nextViewing } from '../ui/calendar';
import { TagMarks } from '../ui/components';
import { ctxOf } from '../ui/actions';
import { CalendarAction } from '../ui/CalendarAction';
import { isInCalendar } from '../lib/viewings';
import { go } from './App';
import { hasCoord, lookup } from '../lib/travel';
import { minutesLabel, travelActive, useTravel } from '../ui/travel';
import { OfferNudge } from './OfferNudge';
import { PhotoButton } from './BookPhotos';
import { monthSplit } from '../lib/month';
import { MonthBar, shown as shownMonth } from '../ui/MonthBar';
import { pick } from '../lib/explain';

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
  group: 'cost' | 'home';
  /** Show how far each value is from the best one. */
  delta?: boolean;
}

export function Compare(props: { book: Map<string, TrackedListing>; settings: Settings; ids: string[]; kind: ListingKind; /** How many homes are picked in Boliger, when that's more than five. */ tooMany?: number }) {
  const { settings } = props;
  const cols: Col[] = props.ids
    .map((id) => props.book.get(id))
    .filter((l): l is TrackedListing => !!l)
    .slice(0, 5)
    .map((l) => ({ l, cost: monthlyCost(l.kind, l.facts, l.overrides, settings) }));
  const travel = useTravel(cols.map((c) => c.l.facts));

  if (cols.length < 2) {
    return (
      <section class="bb-empty">
        <h2 class="bb-serif">{t('compare')}</h2>
        <p>{props.tooMany ? t('compareTooMany', { n: props.tooMany }) : t('compareEmpty')}</p>
        <p>
          <a class="bb-btn bb-btn--primary" href="#homes">
            {t('backToHomes')}
          </a>
        </p>
      </section>
    );
  }

  const isRent = cols[0].l.kind === 'rent';
  const n = (v: number | undefined, fmt: (x: number) => string = (x) => amount(x)) => (v == null || !Number.isFinite(v) ? '' : fmt(v));
  const buy = (c: Col) => (c.cost.kind === 'buy' ? c.cost : undefined);
  /** Monthly figures mean nothing without a price or rent (and, buying, a loan offer). */
  const known = (c: Col, v: number | undefined) => (c.cost.incomplete ? undefined : v);
  /** Figures from the price alone, which need no loan offer. */
  const priced = (c: Col, v: number | undefined) => (buy(c)?.price ? v : undefined);
  /** Monthly totals as shown (to the nearest 10 kr), so the best mark and the gaps match what you read. */
  const r10 = (v: number | undefined) => (v == null ? v : Math.round(v / 10) * 10);
  const rent = (c: Col) => (c.cost.kind === 'rent' ? c.cost : undefined);
  // The month per home, once pay is given: same scale for all, so the bars line up.
  const months = new Map(cols.map((c) => [c.l.id, monthSplit(c.cost, settings)]));
  const mo = (c: Col) => months.get(c.l.id);
  const paid = cols.some((c) => !!mo(c));

  const rows: RowDef[] = isRent
    ? [
        { label: t('rentLine'), value: (c) => known(c, rent(c)?.rent), better: 'low', group: 'cost' },
        { label: t('deposit'), value: (c) => (rent(c)?.depositSource === 'missing' ? undefined : rent(c)?.deposit), better: 'low', group: 'cost' },
        { label: t('colMonthly'), value: (c) => known(c, r10(c.cost.monthly)), better: 'low', show: (c) => <strong>{n(known(c, r10(c.cost.monthly)), (x) => kr(x))}</strong>, group: 'cost', delta: true },
        ...(paid
          ? ([
              { label: pick(['Måneden din', 'Your month', 'Måneden deres']), value: () => undefined, show: (c) => (mo(c) ? <MonthBar m={mo(c)!} class="bb-mb--wide bb-cmp-mb" /> : ''), group: 'cost' },
              {
                label: pick(['Igjen til deg', 'Left for you', 'Igjen til dere']),
                value: (c) => (mo(c) ? shownMonth(mo(c)!).left : undefined),
                show: (c) => (mo(c) ? <span class={mo(c)!.verdict === 'tight' ? 'bb-warn-text' : undefined}>{amount(shownMonth(mo(c)!).left)}</span> : ''),
                better: 'high',
                group: 'cost',
              },
            ] satisfies RowDef[])
          : []),
        { label: t('upfront'), value: (c) => known(c, rent(c)?.upfront), better: 'low', group: 'cost' },
        { label: t('rentPerSqm'), value: (c) => pricePerSqm(c.cost, c.l.facts), better: 'low', group: 'home' },
        { label: t('area'), value: (c) => c.l.facts.area, better: 'high', show: (c) => n(c.l.facts.area, sqm), group: 'home' },
        { label: t('bedrooms'), value: (c) => c.l.facts.bedrooms, better: 'high', group: 'home' },
        { label: t('availableFrom'), value: () => undefined, show: (c) => c.l.facts.availableFrom ?? '', group: 'home' },
        { label: t('furnishing'), value: () => undefined, show: (c) => c.l.facts.furnishing ?? '', group: 'home' },
        { label: t('pets'), value: () => undefined, show: (c) => (c.l.facts.petsAllowed == null ? '' : t(c.l.facts.petsAllowed ? 'yes' : 'no')), group: 'home' },
      ]
    : [
        { label: t('expectedPrice'), value: (c) => priced(c, buy(c)?.price), better: 'low', group: 'cost' },
        // Price, purchase costs and shared debt, at the price you expect to pay.
        { label: t('totalPrice'), value: (c) => priced(c, buy(c)?.total), better: 'low', group: 'cost' },
        { label: t('sharedDebt'), value: (c) => (buy(c)?.sharedDebtSource === 'missing' ? undefined : priced(c, buy(c)?.sharedDebt)), better: 'low', group: 'cost' },
        { label: t('colMonthly'), value: (c) => known(c, r10(c.cost.monthly)), better: 'low', show: (c) => <strong>{n(known(c, r10(c.cost.monthly)), (x) => kr(x))}</strong>, group: 'cost', delta: true },
        ...(paid
          ? ([
              { label: pick(['Måneden din', 'Your month', 'Måneden deres']), value: () => undefined, show: (c) => (mo(c) ? <MonthBar m={mo(c)!} class="bb-mb--wide bb-cmp-mb" /> : ''), group: 'cost' },
              { label: pick(['Bokostnad', 'Living cost']), value: (c) => (mo(c) ? shownMonth(mo(c)!).bo : undefined), better: 'low', group: 'cost' },
              { label: pick(['Nedbetaling', 'Paying down']), value: (c) => (mo(c) ? shownMonth(mo(c)!).ned : undefined), group: 'cost' },
              {
                label: pick(['Igjen til deg', 'Left for you', 'Igjen til dere']),
                value: (c) => (mo(c) ? shownMonth(mo(c)!).left : undefined),
                show: (c) => (mo(c) ? <span class={mo(c)!.verdict === 'tight' ? 'bb-warn-text' : undefined}>{amount(shownMonth(mo(c)!).left)}</span> : ''),
                better: 'high',
                group: 'cost',
              },
              {
                label: pick(['Igjen om renta stiger 3 poeng', 'Left if the rate rises 3 points', 'Igjen om renta stiger 3 poeng']),
                value: (c) => (mo(c) && mo(c)!.extra > 0 ? shownMonth(mo(c)!).leftStress : undefined),
                show: (c) => {
                  const m = mo(c);
                  if (!m || m.extra <= 0) return '';
                  const v = shownMonth(m).leftStress;
                  return <span class={m.want > 0 && v < m.want ? 'bb-warn-text' : undefined}>{amount(v)}</span>;
                },
                better: 'high',
                group: 'cost',
              },
            ] satisfies RowDef[])
          : [{ label: t('afterTax'), value: (c: Col) => known(c, r10(buy(c)?.monthlyAfterTax)), better: 'low' as const, group: 'cost' as const }]),
        { label: t('sharedCost'), value: (c) => (buy(c)?.shared.source === 'missing' ? undefined : buy(c)?.shared.amount), better: 'low', group: 'cost' },
        { label: t('municipal'), value: (c) => (buy(c)?.municipal.source === 'missing' ? undefined : buy(c)?.municipal.amount), better: 'low', group: 'cost' },
        { label: t('equityNeeded'), value: (c) => priced(c, buy(c)?.equityNeeded), better: 'low', group: 'cost' },
        { label: t('area'), value: (c) => c.l.facts.area, better: 'high', show: (c) => n(c.l.facts.area, sqm), group: 'home' },
        { label: t('pricePerSqm'), value: (c) => pricePerSqm(c.cost, c.l.facts), better: 'low', group: 'home' },
        { label: t('bedrooms'), value: (c) => c.l.facts.bedrooms, better: 'high', group: 'home' },
        { label: t('rooms'), value: (c) => c.l.facts.rooms, better: 'high', group: 'home' },
        { label: t('built'), value: (c) => c.l.facts.constructionYear, better: 'high', show: (c) => c.l.facts.constructionYear ?? '', group: 'home' },
        { label: t('plotArea'), value: (c) => c.l.facts.plotArea, show: (c) => n(c.l.facts.plotArea, sqm), group: 'home' },
        { label: t('ownership'), value: () => undefined, show: (c) => c.l.facts.ownershipType ?? '', group: 'home' },
        { label: t('energy'), value: () => undefined, show: (c) => c.l.facts.energyLabel ?? '', group: 'home' },
        ...(LISTING_TEXT_WARNINGS
          ? ([
            {
              label: t('tg3Row'),
              value: (c) => readCondition(c.l.facts.condition)?.tg3,
              show: (c) => {
                const k = readCondition(c.l.facts.condition);
                if (k?.tg3 != null) return amount(k.tg3);
                if (k?.tg3Pct != null) return t('tg3RowShare', { pct: `${amount(k.tg3Pct)} %` });
                return '';
              },
              better: 'low',
              group: 'home',
            },
            ] satisfies RowDef[])
          : []),
      ];

  // Travel time (opt-in) leads the home group: one row per saved place.
  if (travelActive(travel)) {
    const minFor = (c: Col, i: number) => (hasCoord(c.l.facts) ? lookup(c.l.facts, travel.state.places, travel.cache)[i]?.min : null);
    const at = rows.findIndex((r) => r.group === 'home');
    travel.state.places.forEach((place, i) => {
      rows.splice(at + i, 0, {
        label: t('travelRow', { place: place.label || place.address }),
        value: (c) => minFor(c, i) ?? undefined,
        show: (c) => {
          const m = minFor(c, i);
          return typeof m === 'number' ? minutesLabel(m) : m === undefined ? '…' : '';
        },
        better: 'low',
        group: 'home',
      });
    });
  }

  const best = (r: RowDef): number | undefined => {
    if (!r.better) return undefined;
    const vals = cols.map(r.value).filter((v): v is number => v != null && Number.isFinite(v) && v >= 0);
    if (vals.length < 2 || new Set(vals).size === 1) return undefined;
    return r.better === 'low' ? Math.min(...vals) : Math.max(...vals);
  };

  const cmpRow = (r: RowDef) => {
    const shown = cols.map((c) => (r.show ? r.show(c) : n(r.value(c))));
    const plain = shown.map((x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : null));
    if (plain.every((x) => x === '')) return null;
    const same = plain.every((x) => x !== null && x === plain[0]);
    const b = best(r);
    return (
      <tr key={r.label} class={same ? 'bb-cmp-same' : undefined} data-bb-tip={same ? t('sameForAll') : undefined}>
        <th scope="row" class="bb-cmp-label">
          {r.label}
        </th>
        {cols.map((c, i) => {
          const v = r.value(c);
          const isBest = b != null && v === b;
          return (
            <td key={c.l.id} class="bb-num">
              <span class={isBest ? 'bb-best' : undefined} data-bb-tip={isBest ? t('tipBest') : undefined}>
                {shown[i]}
              </span>
              {r.delta && b != null && v != null && v > b && <span class="bb-cmp-delta">{t('vsCheapestMonthly', { amount: amount(v - b) })}</span>}
            </td>
          );
        })}
      </tr>
    );
  };

  const [plans, setPlans] = useState<{ id: string; open: string }>();
  const plansOf = plans && cols.find((c) => c.l.id === plans.id)?.l;
  const anyPlans = cols.some((c) => c.l.facts.floorPlans?.length);
  const anyProspectus = cols.some((c) => safeLinkUrl(c.l.facts.prospectusUrl));

  const remove = (id: string) => go('compare', cols.map((c) => c.l.id).filter((x) => x !== id));

  return (
    <section class="bb-compare">
      {cols.some((c) => c.cost.kind === 'buy' && c.cost.missing === 'offer') && <OfferNudge />}
      <div class="bb-table-wrap bb-cmp-wrap">
        <table class="bb-cmp" style={{ '--cols': cols.length } as any}>
          <thead>
            {/* Photos scroll away; the address row below them stays at the top
                of the window, so a long table never loses which column is which. */}
            <tr class="bb-cmp-photos">
              <td class="bb-cmp-label" />
              {cols.map((c) => (
                <td key={c.l.id} class="bb-cmp-photo">
                  {finnImage(coverImage(c.l), 480) ? (
                    <PhotoButton listing={c.l} class="bb-cmp-img-btn">
                      <img
                        src={finnImage(coverImage(c.l), 480)}
                        srcset={`${finnImage(coverImage(c.l), 480)} 480w, ${finnImage(coverImage(c.l), 960)} 960w`}
                        sizes={`calc((100vw - 260px) / ${cols.length})`}
                        alt=""
                        class="bb-cmp-img"
                        decoding="async"
                      />
                    </PhotoButton>
                  ) : (
                    <span class="bb-cmp-img bb-thumb--none" aria-hidden="true">
                      {c.l.kind === 'rent' ? <KeyRound /> : <House />}
                    </span>
                  )}
                  <button type="button" class="bb-icon-btn bb-cmp-x" aria-label={t('removeFromCompare')} data-bb-tip-title={t('removeFromCompare')} data-bb-tip={t('tipRemoveFromCompare')} onClick={() => remove(c.l.id)}>
                    <X />
                  </button>
                </td>
              ))}
            </tr>
            <tr class="bb-cmp-heads">
              <td class="bb-cmp-label" />
              {cols.map((c) => (
                <th scope="col" key={c.l.id} class="bb-cmp-head">
                  <a href={listingUrl(c.l.id, c.l.url)} target="_blank" rel="noopener" class="bb-cmp-addr bb-serif">
                    {c.l.facts.address || c.l.facts.title || c.l.id}
                    <ExternalLink aria-hidden="true" />
                  </a>
                  <span class="bb-home-place">{placeLine(c.l.facts.localArea, c.l.facts.city)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(['cost', 'home'] as const).map((g) => (
              <Fragment key={g}>
                <tr class="bb-cmp-group">
                  <th scope="rowgroup" colSpan={cols.length + 1}>
                    {t(g === 'cost' ? 'groupCost' : 'groupHome')}
                  </th>
                </tr>
                {rows.filter((r) => r.group === g).map(cmpRow)}
              </Fragment>
            ))}
            {(anyPlans || anyProspectus) && (
              <tr class="bb-cmp-group">
                <th scope="rowgroup" colSpan={cols.length + 1}>
                  {t('groupDocuments')}
                </th>
              </tr>
            )}
            {anyPlans && (
              <tr class="bb-cmp-plans-row">
                <th scope="row" class="bb-cmp-label">
                  {t('floorPlans')}
                </th>
                {cols.map((c) => (
                  <td key={c.l.id}>
                    {c.l.facts.floorPlans?.length ? (
                      <div class="bb-cmp-plans">
                        {c.l.facts.floorPlans.map((p) => (
                          <button key={p.uri} type="button" class="bb-cmp-plan" onClick={() => setPlans({ id: c.l.id, open: p.uri })}>
                            <FinnPhoto photo={p} width={480} sizes={`calc((100vw - 260px) / ${cols.length})`} alt={p.caption ? '' : t('floorPlans')} />
                            {p.caption && <span class="bb-cmp-plan-cap">{p.caption}</span>}
                          </button>
                        ))}
                      </div>
                    ) : (
                      null
                    )}
                  </td>
                ))}
              </tr>
            )}
            {anyProspectus && (
              <tr>
                <th scope="row" class="bb-cmp-label">
                  {t('prospectusRow')}
                </th>
                {cols.map((c) => {
                  const href = safeLinkUrl(c.l.facts.prospectusUrl);
                  return (
                    <td key={c.l.id}>
                      {href ? (
                        <a class="bb-prospectus-link" href={href} target="_blank" rel="noopener noreferrer">
                          <FileText aria-hidden="true" />
                          {t('prospectusShort')}
                          <ExternalLink aria-hidden="true" class="bb-ext" />
                        </a>
                      ) : (
                        null
                      )}
                    </td>
                  );
                })}
              </tr>
            )}
            <tr class="bb-cmp-group">
              <th scope="rowgroup" colSpan={cols.length + 1}>
                {t('groupYours')}
              </th>
            </tr>
            {cols.some((c) => nextViewing(c.l.facts.viewings)) && (
              <tr>
                <th scope="row" class="bb-cmp-label">
                  {t('nextViewing')}
                </th>
                {cols.map((c) => {
                  const v = nextViewing(c.l.facts.viewings);
                  return (
                    <td key={c.l.id}>
                      {v ? (
                        <span class="bb-viewing-cell">
                          <span>{weekdayTime(v.start)}</span>
                          {!c.l.rejected && (
                            <CalendarAction icon ctx={ctxOf(c.l)} viewing={v} link={settings.calendarLink} asked={settings.calendarAsked} note={c.l.note} inCalendar={isInCalendar(c.l, v)} />
                          )}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            )}
            <tr>
              <th scope="row" class="bb-cmp-label">
                {t('tags')}
              </th>
              {cols.map((c) => (
                <td key={c.l.id} class="bb-cmp-tags">
                  {c.l.tags.length ? <TagMarks ids={c.l.tags} tags={settings.tags} /> : null}
                </td>
              ))}
            </tr>
            {cols.some((c) => c.l.note) && (
            <tr class="bb-cmp-notes">
              <th scope="row" class="bb-cmp-label">
                {t('note')}
              </th>
              {cols.map((c) => (
                <td key={c.l.id} class="bb-cmp-note">
                  {c.l.note || null}
                </td>
              ))}
            </tr>
            )}
          </tbody>
        </table>
      </div>
      <p class="bb-small bb-muted">{t('bestExplained')}</p>
      {plansOf && plans && (
        <GalleryDialog
          gallery={{ photos: [], floorPlans: plansOf.facts.floorPlans ?? [] }}
          title={`${t('floorPlansOf')}: ${plansOf.facts.address || plansOf.facts.title || plansOf.id}`}
          tab="plans"
          open={plans.open}
          onClose={() => setPlans(undefined)}
        />
      )}
    </section>
  );
}
