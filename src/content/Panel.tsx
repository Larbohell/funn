import { BookOpen, CalendarPlus, Landmark, ChevronRight, PanelRightClose, TriangleAlert, TrendingDown, TrendingUp, Undo2, X } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { finnTopInset, watchTopInset } from './finnChrome';
import { BRAND } from '../brand';
import { monthlyCost, pricePerSqm } from '../lib/cost';
import { amount, date, kr, placeLine, sqm, weekdayTime } from '../lib/format';
import { t, type StringKey } from '../lib/i18n';
import { saveSettings, type ListingContext } from '../lib/store';
import { priceTrend } from '../lib/tracking';
import type { ChangeEvent, Settings, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { downloadIcs, nextViewing, viewingIcs } from '../ui/calendar';
import { NoteField, StrikeForm, TagPicker, Toast, type ToastState } from '../ui/components';
import { CostLedger } from '../ui/CostLedger';
import { useListing } from '../ui/state';

const FIELD_LABEL: Record<ChangeEvent['field'], StringKey> = {
  askingPrice: 'askingPrice',
  totalPrice: 'totalPrice',
  sharedCostMonthly: 'sharedCost',
  sharedDebt: 'sharedDebt',
  rentMonthly: 'rentLine',
  deposit: 'deposit',
  status: 'status',
};

export function Panel({ ctx, settings }: { ctx: ListingContext; settings: Settings }) {
  const stored = useListing(ctx.id);
  const [striking, setStriking] = useState(false);
  const [toast, setToast] = useState<ToastState>();
  const open = settings.panelOpen;
  useEffect(() => {
    if (open) document.documentElement.setAttribute('data-bb-panel', 'open');
    else document.documentElement.removeAttribute('data-bb-panel');
    return () => document.documentElement.removeAttribute('data-bb-panel');
  }, [open]);

  // Always sit below Finn's fixed top bar, never over its menus.
  const [top, setTop] = useState(() => finnTopInset());
  useEffect(() => watchTopInset(setTop), []);
  if (stored === null) return null;

  const listing: TrackedListing | undefined = stored;
  const facts = listing ? { ...listing.facts, ...ctx.facts } : ctx.facts;
  const overrides = listing?.overrides ?? {};
  const struck = listing?.rejected;
  const tagColor = listing?.tags.length ? settings.tags.find((x) => x.id === listing.tags[0])?.color : undefined;
  const cost = monthlyCost(ctx.kind, facts, overrides, settings);

  if (!open) {
    return (
      <button
        type="button"
        class="bb-ribbon"
        style={{ top: `${top}px` }}
        data-color={struck ? 'struck' : tagColor}
        aria-label={t('openPanel')}
        title={t('openPanel')}
        onClick={() => saveSettings({ panelOpen: true })}
      >
        <span class="bb-ribbon-word">{BRAND.name}</span>
        {!cost.incomplete && <span class="bb-ribbon-cost bb-num">{kr(cost.monthly, { round: 100 })}</span>}
      </button>
    );
  }

  const ppsqm = pricePerSqm(cost, facts);
  const viewing = nextViewing(facts.viewings);
  const trend = listing ? priceTrend(listing) : undefined;
  const place = placeLine(facts.localArea, facts.city);
  const needsOffer = cost.kind === 'buy' && cost.missing === 'offer';
  const ledgerOpen = settings.ledgerOpen || (cost.incomplete && !needsOffer);

  const doStrike = async (reason?: string) => {
    setStriking(false);
    const undo = await act.strikeUndoable(ctx, reason);
    setToast({ message: t('struckToast'), action: { label: t('undo'), run: undo } });
  };

  return (
    <aside class="bb-panel" style={{ top: `${top}px` }} aria-label={BRAND.name} data-struck={struck ? 'true' : undefined}>
      <header class="bb-p-head">
        <div class="bb-p-title">
          <h2 class={`bb-p-address bb-serif${struck ? ' bb-struck' : ''}`}>{facts.address || facts.title || t('thisHome')}</h2>
          {place && <p class="bb-p-place">{place}</p>}
        </div>
        <div class="bb-p-tools">
          <button type="button" class="bb-icon-btn" title={t('openBook')} aria-label={t('openBook')} onClick={() => act.openDashboard()}>
            <BookOpen />
          </button>
          <button type="button" class="bb-icon-btn" title={t('tuckAway')} aria-label={t('tuckAway')} onClick={() => saveSettings({ panelOpen: false })}>
            <PanelRightClose />
          </button>
        </div>
      </header>

      <div class="bb-p-body">
        {struck ? (
          <section class="bb-p-sec bb-p-struck">
            <p>
              <span class="bb-pen-note">{t('struckOn', { date: date(struck.at) })}</span>
              {struck.reason && <span class="bb-pen-reason"> · {struck.reason}</span>}
            </p>
            <button type="button" class="bb-btn bb-btn--quiet" onClick={() => act.restore(ctx)}>
              <Undo2 aria-hidden="true" />
              {t('restore')}
            </button>
          </section>
        ) : null}

        {trend && (
          <section class="bb-p-sec">
            <p class={`bb-change bb-change--${trend.to < trend.from ? 'down' : 'up'}`}>
              {trend.to < trend.from ? <TrendingDown aria-hidden="true" /> : <TrendingUp aria-hidden="true" />}
              {t(trend.to < trend.from ? 'priceDown' : 'priceUp', {
                field: t(FIELD_LABEL[trend.field]),
                amount: kr(Math.abs(trend.to - trend.from)),
                date: date(trend.since),
              })}
            </p>
          </section>
        )}

        <section class="bb-p-sec bb-p-sum" aria-label={t('monthlyCost')}>
          {needsOffer ? (
            <div class="bb-nudge">
              <p>{t('needsOffer')}</p>
              <button type="button" class="bb-btn bb-btn--primary bb-btn--small" onClick={() => act.openDashboard('money')}>
                <Landmark aria-hidden="true" />
                {t('addOfferCta')}
              </button>
            </div>
          ) : cost.incomplete ? (
            <p class="bb-callout bb-callout--warn">{t(ctx.kind === 'rent' ? 'missingRent' : 'missingPrice')}</p>
          ) : (
            <>
              <p class="bb-sum-figure">
                <span class="bb-sum-amount bb-serif bb-num">{kr(cost.monthly, { round: 10 })}</span>
                <span class="bb-sum-unit">{t('perMonthWord')}</span>
              </p>
              <p class="bb-sum-sub bb-num">
                {[
                  cost.kind === 'buy'
                    ? t('afterTaxShort', { amount: kr(cost.monthlyAfterTax, { round: 10 }) })
                    : cost.deposit > 0
                      ? t('depositLine', { amount: kr(cost.deposit) })
                      : null,
                  facts.area != null ? sqm(facts.area) : null,
                  ppsqm != null ? `${kr(ppsqm, { round: ctx.kind === 'rent' ? 1 : 100 })}/m²` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {cost.kind === 'buy' && cost.equityShortfall > 0 && (
                <p class="bb-callout bb-callout--warn">
                  <TriangleAlert aria-hidden="true" />
                  <span>{t('equityShort', { amount: kr(cost.equityShortfall) })}</span>
                </p>
              )}
            </>
          )}
          {viewing && (
            <div class="bb-viewing">
              <div>
                <span class="bb-small bb-muted">{t('nextViewing')}</span>
                <div class="bb-serif bb-viewing-time">{weekdayTime(viewing.start)}</div>
              </div>
              <button
                type="button"
                class="bb-btn bb-btn--quiet"
                onClick={() =>
                  downloadIcs(
                    `visning-${ctx.id}.ics`,
                    viewingIcs({
                      id: ctx.id,
                      start: viewing.start,
                      end: viewing.end,
                      title: `${t('viewing')}: ${facts.address || facts.title || ctx.id}`,
                      location: [facts.address, facts.postalCode && `${facts.postalCode} ${facts.city ?? ''}`].filter(Boolean).join(', '),
                      url: ctx.url,
                      note: listing?.note,
                    }),
                  )
                }
              >
                <CalendarPlus aria-hidden="true" />
                {t('addToCalendar')}
              </button>
            </div>
          )}
        </section>

        <section class="bb-p-sec">
          <h3 class="bb-h">{t('tags')}</h3>
          <TagPicker
            tags={settings.tags}
            selected={listing?.tags ?? []}
            onToggle={(id) => act.toggleTag(ctx, id)}
            onCreate={async (tag) => {
              await act.createTag(tag);
              await act.toggleTag(ctx, tag.id);
            }}
          />
          {!listing && <p class="bb-hint">{t('notInBookYet')}</p>}
        </section>

        <section class="bb-p-sec">
          <h3 class="bb-h">{t('note')}</h3>
          <NoteField value={listing?.note ?? ''} onSave={(note) => (listing || note) && act.setNote(ctx, note)} />
        </section>

        <section class="bb-p-sec">
          <h3 class="bb-h">
            <button
              type="button"
              class="bb-disclose"
              aria-expanded={ledgerOpen}
              aria-controls="bb-ledger"
              onClick={() => saveSettings({ ledgerOpen: !settings.ledgerOpen })}
              disabled={cost.incomplete && !needsOffer}
            >
              <ChevronRight aria-hidden="true" />
              {t('howItAddsUp')}
            </button>
            {ledgerOpen && <small>{t('clickNumbers')}</small>}
          </h3>
          {ledgerOpen && (
            <div id="bb-ledger">
            <CostLedger
              kind={ctx.kind}
              facts={facts}
              overrides={overrides}
              settings={settings}
              onOverride={(p) => act.setOverrides(ctx, p)}
              onSettings={(p) => saveSettings(p)}
            />
            </div>
          )}
        </section>

        <section class="bb-p-sec">
          <h3 class="bb-h">{t('facts')}</h3>
          <dl class="bb-facts">
            {cost.kind === 'buy' && facts.askingPrice != null && <Fact label={t('askingPrice')} value={kr(facts.askingPrice)} />}
            {facts.rooms != null && <Fact label={t('rooms')} value={amount(facts.rooms)} />}
            {facts.bedrooms != null && <Fact label={t('bedrooms')} value={amount(facts.bedrooms)} />}
            {facts.propertyType && <Fact label={t('propertyType')} value={facts.propertyType} />}
            {facts.constructionYear != null && <Fact label={t('built')} value={String(facts.constructionYear)} />}
            {facts.ownershipType && <Fact label={t('ownership')} value={facts.ownershipType} />}
            {facts.sharedDebt != null && facts.sharedDebt > 0 && <Fact label={t('sharedDebt')} value={kr(facts.sharedDebt)} />}
            {facts.energyLabel && <Fact label={t('energy')} value={facts.energyLabel} />}
            {facts.availableFrom && <Fact label={t('availableFrom')} value={date(facts.availableFrom)} />}
            {facts.furnishing && <Fact label={t('furnishing')} value={facts.furnishing} />}
            {facts.petsAllowed != null && <Fact label={t('pets')} value={t(facts.petsAllowed ? 'yes' : 'no')} />}
          </dl>
        </section>

        {listing && listing.changes.length > 0 && (
          <section class="bb-p-sec">
            <h3 class="bb-h">{t('changes')}</h3>
            <ul class="bb-changes">
              {[...listing.changes].reverse().slice(0, 6).map((c) => (
                <li key={`${c.at}-${c.field}`}>
                  <span class="bb-muted bb-small">{date(c.at)}</span>
                  <span>
                    {t('changeLine', {
                      field: t(FIELD_LABEL[c.field]),
                      from: typeof c.from === 'number' ? kr(c.from) : t(statusKey(c.from)),
                      to: typeof c.to === 'number' ? kr(c.to) : t(statusKey(c.to)),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {!struck && (
        <footer class="bb-p-foot">
          {striking ? (
            <StrikeForm onStrike={doStrike} onCancel={() => setStriking(false)} />
          ) : (
            <div class="bb-row">
              <button type="button" class="bb-btn bb-btn--pen" onClick={() => setStriking(true)}>
                <X aria-hidden="true" />
                {t('notInterested')}
              </button>
              {listing && (
                <button
                  type="button"
                  class="bb-btn bb-btn--quiet bb-push"
                  onClick={async () => {
                    const copy = listing;
                    await act.removeFromBook(ctx.id);
                    setToast({ message: t('removedFromBook'), action: { label: t('undo'), run: () => act.putBack(copy) } });
                  }}
                >
                  {t('removeFromBook')}
                </button>
              )}
            </div>
          )}
        </footer>
      )}
      <Toast toast={toast} onDone={() => setToast(undefined)} />
    </aside>
  );
}

function statusKey(v: unknown): StringKey {
  switch (v) {
    case 'sold':
      return 'statusSold';
    case 'rented':
      return 'statusRented';
    case 'inactive':
      return 'statusInactive';
    default:
      return 'statusActive';
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd title={value}>{value}</dd>
    </div>
  );
}
