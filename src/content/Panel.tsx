import { BookOpen, ChevronLeft, Landmark, ChevronRight, DraftingCompass, ExternalLink, FileText, Images, PanelRightClose, TriangleAlert, TrendingDown, TrendingUp, Undo2, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { finnTopInset, watchTopInset } from './finnChrome';
import { BRAND } from '../brand';
import { monthlyCost, pricePerSqm } from '../lib/cost';
import { amount, date, kr, placeLine, sqm, weekdayTime } from '../lib/format';
import { t, type StringKey } from '../lib/i18n';
import { saveSettings, type ListingContext } from '../lib/store';
import { priceTrend } from '../lib/tracking';
import type { ChangeEvent, Settings, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { nextViewing } from '../ui/calendar';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import { isInCalendar } from '../lib/viewings';
import { WatchAsk } from '../ui/WatchAsk';
import { NoteField, SaveToggle, StrikeForm, TagPicker, Toast, UnsaveConfirm, type ToastState } from '../ui/components';
import { CostLedger } from '../ui/CostLedger';
import { FinnPhoto, GalleryDialog, type GalleryTab, type PhotoActions } from '../ui/Gallery';
import type { Gallery } from '../lib/finn/media';
import { finnPhotoClicks } from './photoClicks';
import { finnImage, safeLinkUrl } from '../lib/sanitize';
import { holdKeys } from './keys';
import type { ConditionFacts } from '../lib/types';
import { readCondition } from '../lib/finn/condition';
import { splitMonthly } from '../lib/finance';
import { meLabel, partnerLabel } from '../ui/names';
import { useListing } from '../ui/state';
import { useTravel } from '../ui/travel';
import { TravelLines } from '../ui/TravelLines';
import { CostNotes } from './CostNotes';
import { Relisted } from './Relisted';

const FIELD_LABEL: Record<ChangeEvent['field'], StringKey> = {
  askingPrice: 'askingPrice',
  totalPrice: 'totalPrice',
  sharedCostMonthly: 'sharedCost',
  sharedDebt: 'sharedDebt',
  rentMonthly: 'rentLine',
  deposit: 'deposit',
  status: 'status',
};

/** The listing panel shown beside search results ("Forhåndsvis"), instead of docked on a listing page. */
export interface PeekMode {
  onClose: () => void;
  /** Where the panel sits: worked out from Finn's layout (see Peek.tsx). */
  style: Record<string, string>;
  /** The listing's own page is still being read. */
  loading?: boolean;
  /** The listing's own page could not be read; we show what the card said. */
  failed?: boolean;
  /** The home as the book has it (undefined: not saved; null: not known yet). Given by
   *  the search page, so moving between homes never blanks the panel while it loads. */
  listing?: TrackedListing | null;
}

export function Panel({ ctx, settings, gallery, peek }: { ctx: ListingContext; settings: Settings; gallery?: Gallery; peek?: PeekMode }) {
  const own = useListing(peek ? undefined : ctx.id);
  const stored = peek ? (peek.listing === null ? undefined : peek.listing) : own;
  const [striking, setStriking] = useState(false);
  const [showGallery, setShowGallery] = useState<{ tab: GalleryTab; open?: string }>();
  // While the photo viewer is open, J, K, Esc and the rest belong to it, not to browsing the list.
  const galleryOpen = !!showGallery;
  useEffect(() => (galleryOpen ? holdKeys() : undefined), [galleryOpen]);
  const [toast, setToast] = useState<ToastState>();
  const [confirmUnsave, setConfirmUnsave] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  // In the quick look the panel moves from home to home without closing.
  useEffect(() => {
    setStriking(false);
    setShowGallery(undefined);
    setConfirmUnsave(false);
  }, [ctx.id]);
  const open = peek ? true : settings.panelOpen;
  // The page's room for the panel (main.tsx and room.css read this).
  useEffect(() => {
    if (peek) return;
    document.documentElement.setAttribute('data-bb-panel', open ? 'open' : 'closed');
  }, [open]);
  // While the panel is on screen, the placeholder paper is not needed.
  const drawn = stored !== null;
  useEffect(() => {
    if (!drawn || peek) return;
    document.documentElement.setAttribute('data-bb-panel-live', '');
    return () => document.documentElement.removeAttribute('data-bb-panel-live');
  }, [drawn]);

  // A click on one of Finn's own photos opens it in our viewer instead.
  useEffect(() => {
    if (peek || !settings.photoViewer || !gallery) return;
    return finnPhotoClicks(gallery, (tab, uri) => setShowGallery({ tab, open: uri }));
  }, [gallery, settings.photoViewer]);

  // Always sit below Finn's fixed top bar, never over its menus.
  const [top, setTop] = useState(() => finnTopInset());
  useEffect(() => watchTopInset(setTop), []);
  // Travel time is opt-in; this stays quiet until the user turns it on.
  const travel = useTravel(open ? [ctx.facts] : []);
  if (stored === null) return null;

  const listing: TrackedListing | undefined = stored;
  const facts = listing ? { ...listing.facts, ...ctx.facts } : ctx.facts;
  const overrides = listing?.overrides ?? {};
  const struck = listing?.rejected;
  const tagColor = listing?.tags.length ? settings.tags.find((x) => x.id === listing.tags[0])?.color : undefined;
  const cost = monthlyCost(ctx.kind, facts, overrides, settings);

  const photoActions: PhotoActions = {
    pin: (p) => act.pinPhoto(ctx, p),
    unpin: (uri) => act.unpinPhoto(ctx, uri),
    move: (uri, by) => act.movePinned(ctx, uri, by),
    hide: (uri) => act.hidePhoto(ctx, uri, gallery?.photos),
    unhide: (uri) => act.unhidePhoto(ctx, uri, gallery?.photos),
    hideMany: (uris) => act.hidePhotos(ctx, uris, gallery?.photos),
    unhideMany: (uris) => act.unhidePhotos(ctx, uris, gallery?.photos),
  };
  const photos = gallery?.photos ?? [];
  const plans = gallery?.floorPlans.length ? gallery.floorPlans : (facts.floorPlans ?? []);
  const galleryDialog = showGallery && (
    <GalleryDialog
      gallery={{ photos, floorPlans: plans }}
      picks={listing?.photos}
      title={t('photosOf', { address: facts.address || facts.title || t('thisHome') })}
      tab={showGallery.tab}
      open={showGallery.open}
      actions={photoActions}
      onClose={() => setShowGallery(undefined)}
    />
  );

  if (!open) {
    return (
      <>
      <button
        type="button"
        class="bb-ribbon"
        style={{ top: `${top}px` }}
        data-color={struck ? 'struck' : tagColor}
        aria-label={t('openPanel')}
        data-bb-tip-title={t('openPanel')}
        data-bb-tip={t('tipOpenPanel')}
        onClick={() => saveSettings({ panelOpen: true })}
      >
        <span class="bb-ribbon-word">{BRAND.name}</span>
        {!cost.incomplete && <span class="bb-ribbon-cost bb-num">{kr(cost.monthly, { round: 100 })}</span>}
      </button>
      {galleryDialog}
      </>
    );
  }

  const ppsqm = pricePerSqm(cost, facts);
  const viewing = nextViewing(facts.viewings);
  const trend = listing ? priceTrend(listing) : undefined;
  const place = placeLine(facts.localArea, facts.city);
  const needsOffer = cost.kind === 'buy' && cost.missing === 'offer';
  const split = cost.incomplete ? undefined : splitMonthly(settings, cost.monthly, { me: meLabel(), partner: partnerLabel() }, cost.kind);
  const ledgerOpen = settings.ledgerOpen || (cost.incomplete && !needsOffer);

  const pinned = listing?.photos?.pinned ?? [];
  const prospectus = safeLinkUrl(facts.prospectusUrl);
  const condition = ctx.kind === 'buy' ? readCondition(facts.condition) : undefined;

  const doStrike = async (reason?: string) => {
    setStriking(false);
    const undo = await act.strikeUndoable(ctx, reason);
    setToast({ message: t('struckToast'), action: { label: t('undo'), run: undo } });
  };

  // Back to the toggle once the question is answered, so keyboard users keep their place.
  const focusToggle = () => requestAnimationFrame(() => asideRef.current?.querySelector<HTMLElement>('[data-bb-save]')?.focus({ preventScroll: true }));
  const keep = () => {
    setConfirmUnsave(false);
    focusToggle();
  };
  const unsave = async () => {
    setConfirmUnsave(false);
    focusToggle();
    if (!listing) return;
    const copy = listing;
    await act.removeFromBook(ctx.id);
    setToast({ message: t('removedFromBook'), action: { label: t('undo'), run: () => act.putBack(copy) } });
  };
  const toggleSave = () => {
    if (!listing) return act.saveHome(ctx);
    // A home with tags or a note asks first; anything else just goes, with undo.
    if (act.unsaveLoss(listing)) setConfirmUnsave((c) => !c);
    else unsave();
  };

  return (
    <aside
      ref={asideRef}
      class={`bb-panel${peek ? ' bb-panel--peek' : ''}`}
      style={peek ? peek.style : { top: `${top}px` }}
      aria-label={peek ? t('quickLookOf', { address: facts.address || facts.title || t('thisHome') }) : BRAND.name}
      data-struck={struck ? 'true' : undefined}
    >
      <header class="bb-p-head">
        <div class="bb-p-title">
          <h2 class={`bb-p-address bb-serif${struck ? ' bb-struck' : ''}`}>{facts.address || facts.title || t('thisHome')}</h2>
          {place && <p class="bb-p-place">{place}</p>}
        </div>
        {peek ? (
          <div class="bb-p-tools">
            {!struck && <SaveToggle icon saved={!!listing} onToggle={toggleSave} />}
            <a class="bb-icon-btn" href={ctx.url} aria-label={t('openListing')} data-bb-tip={t('openOnFinn')}>
              <ExternalLink />
            </a>
            <button type="button" class="bb-icon-btn" aria-label={t('closeQuickLook')} onClick={peek.onClose}>
              <X />
            </button>
          </div>
        ) : (
        <div class="bb-p-tools">
          {struck ? (
            <button
              type="button"
              class="bb-icon-btn"
              data-bb-restore=""
              aria-label={t('restore')}
              data-bb-tip-title={t('restore')}
              data-bb-tip={t('tipRestore')}
              onClick={() => act.restore(ctx)}
            >
              <Undo2 />
            </button>
          ) : (
            <>
              <SaveToggle icon saved={!!listing} onToggle={toggleSave} />
              <button
                type="button"
                class="bb-icon-btn bb-icon-btn--pen"
                data-bb-rule-out=""
                aria-label={t('notInterested')}
                aria-expanded={striking}
                data-bb-tip-title={t('notInterested')}
                data-bb-tip={t('strikeHint')}
                onClick={() => setStriking((v) => !v)}
              >
                <X />
              </button>
            </>
          )}
          <button type="button" class="bb-icon-btn" data-bb-tip-title={t('openBook')} data-bb-tip={t('tipOpenBook')} aria-label={t('openBook')} onClick={() => act.openDashboard()}>
            <BookOpen />
          </button>
          <button
            type="button"
            class="bb-icon-btn"
            data-bb-tip-title={t('tuckAway')}
            data-bb-tip={t('tipTuckAway')}
            aria-label={t('tuckAway')}
            onClick={() => {
              setStriking(false);
              saveSettings({ panelOpen: false });
            }}
          >
            <PanelRightClose />
          </button>
        </div>
        )}
      </header>
      {!peek && !struck && striking && (
        <div class="bb-p-strike">
          <StrikeForm
            onStrike={doStrike}
            onCancel={() => {
              setStriking(false);
              requestAnimationFrame(() => asideRef.current?.querySelector<HTMLElement>('[data-bb-rule-out]')?.focus({ preventScroll: true }));
            }}
          />
        </div>
      )}
      {confirmUnsave && listing && act.unsaveLoss(listing) && (
        <div class="bb-p-unsave" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), keep())}>
          <UnsaveConfirm autoFocus loss={act.unsaveLoss(listing)!} onConfirm={unsave} onCancel={keep} />
        </div>
      )}
      {listing && !struck && !settings.autoCheckAsked && (
        <div class="bb-p-unsave">
          <WatchAsk variant="band" onAnswered={(message) => setToast({ message })} />
        </div>
      )}

      <div class="bb-p-body">
        {peek && (photos.length > 0 ? (
          <PeekPhotos photos={photos} onOpen={(uri) => setShowGallery({ tab: 'photos', open: uri })} />
        ) : peek.loading ? (
          <div class="bb-peek-photo bb-peek-photo--empty" aria-hidden="true" />
        ) : null)}
        {peek?.loading && <p class="bb-peek-status bb-small bb-muted" role="status">{t('quickLoading')}</p>}
        {peek?.failed && <p class="bb-peek-status bb-small bb-muted" role="status">{t('quickFailed')}</p>}
        {struck ? (
          <section class="bb-p-sec bb-p-struck">
            <p>
              <span class="bb-pen-note">{t('struckOn', { date: date(struck.at) })}</span>
              {struck.reason && <span class="bb-pen-reason"> · {struck.reason}</span>}
            </p>
            <button type="button" class="bb-btn bb-btn--quiet" data-bb-tip={t('tipRestore')} onClick={() => act.restore(ctx)}>
              <Undo2 aria-hidden="true" />
              {t('restore')}
            </button>
          </section>
        ) : null}

        <Relisted ctx={ctx} listing={listing} facts={facts} onToast={setToast} />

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
              {split && (
                <p class="bb-sum-split bb-num">
                  {split.map((p) => `${p.name} ${kr(p.amount, { round: 10 })}`).join(' · ')}
                </p>
              )}
              {cost.kind === 'buy' && cost.equityShortfall > 0 && (
                <p class="bb-callout bb-callout--warn">
                  <TriangleAlert aria-hidden="true" />
                  <span>{t(settings.together ? 'equityShortTogether' : 'equityShort', { amount: kr(cost.equityShortfall) })}</span>
                </p>
              )}
            </>
          )}
          <TravelLines home={facts} travel={travel} class="bb-p-travel" />
          {viewing && (
            <div class="bb-viewing">
              <div>
                <span class="bb-small bb-muted">{t('nextViewing')}</span>
                <div class="bb-serif bb-viewing-time">{weekdayTime(viewing.start)}</div>
              </div>
              <CalendarAction
                ctx={{ ...ctx, facts }}
                viewing={viewing}
                link={settings.calendarLink}
                note={listing?.note}
                inCalendar={!!listing && isInCalendar(listing, viewing)}
                onAdded={(how) => setToast({ message: addedMessage(how) })}
              />
            </div>
          )}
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

        {ctx.kind === 'buy' && <CostNotes notes={ctx.facts.costNotes} />}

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
        </section>

        <section class="bb-p-sec">
          <h3 class="bb-h">{t('note')}</h3>
          <NoteField kind={ctx.kind} value={listing?.note ?? ''} onSave={(note) => (listing || note) && act.setNote(ctx, note)} />
        </section>

        {(photos.length > 0 || plans.length > 0 || pinned.length > 0) && (
          <section class="bb-p-sec bb-p-photos">
            <h3 class="bb-h">{pinned.length ? t('photosYouPinned') : t('photosSection')}</h3>
            {pinned.length > 0 ? (
              <ul class="bb-pins" role="list">
                {pinned.map((p) => (
                  <li key={p.uri}>
                    <button type="button" class="bb-pin" data-bb-tip={p.caption || undefined} aria-label={`${t('openPinned')}${p.caption ? `: ${p.caption}` : ''}`} onClick={() => setShowGallery({ tab: plans.some((x) => x.uri === p.uri) ? 'plans' : 'photos', open: p.uri })}>
                      <FinnPhoto photo={p} width={240} class="bb-pin-img" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              photos.length > 0 && <p class="bb-hint">{t('pinHintPanel')}</p>
            )}
            <div class="bb-row bb-photo-btns">
              {photos.length > 0 && (
                <button type="button" class="bb-btn bb-btn--quiet" onClick={() => setShowGallery({ tab: 'photos' })}>
                  <Images aria-hidden="true" />
                  {t('seeAllPhotos', { n: photos.length })}
                </button>
              )}
              {plans.length > 0 && (
                <button type="button" class="bb-btn bb-btn--quiet" onClick={() => setShowGallery({ tab: 'plans' })}>
                  <DraftingCompass aria-hidden="true" />
                  {t('seeFloorPlans', { n: plans.length })}
                </button>
              )}
            </div>
          </section>
        )}

        {(condition || prospectus) && (
          <section class="bb-p-sec bb-p-cond">
            <h3 class="bb-h">{t(condition ? 'conditionSection' : 'prospectusRow')}</h3>
            {condition && <ConditionSummary c={condition} />}
            {prospectus && <ProspectusLink href={prospectus} />}
          </section>
        )}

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

      {/* The quick look keeps "Velg bort" down here: its header already has a
          close cross, and two crosses side by side would be a guess. */}
      {peek && !struck && (
        <footer class="bb-p-foot">
          {striking ? (
            <StrikeForm onStrike={doStrike} onCancel={() => setStriking(false)} />
          ) : (
            <div class="bb-row">
              <button type="button" class="bb-btn bb-btn--pen" data-bb-tip={t('strikeHint')} onClick={() => setStriking(true)}>
                <X aria-hidden="true" />
                {t('notInterested')}
              </button>
              {peek && settings.keyboardSkim && (
                <span class="bb-peek-keys bb-small bb-muted">
                  <kbd>J</kbd>
                  <kbd>K</kbd>
                  {t('quickKeysHint')}
                </span>
              )}
            </div>
          )}
        </footer>
      )}
      <Toast toast={toast} onDone={() => setToast(undefined)} />
      {galleryDialog}
    </aside>
  );
}

/** "3 × TG3 · 14 × TG2", what got TG3 in the agent's words, and where it came from. */
export function ConditionSummary({ c }: { c: ConditionFacts }) {
  const [all, setAll] = useState(false);
  const part = (g: 3 | 2) => {
    const n = g === 3 ? c.tg3 : c.tg2;
    const pct = g === 3 ? c.tg3Pct : c.tg2Pct;
    if (n != null) return n === 0 ? t('tgNone', { g }) : t('tgCount', { n, g });
    if (pct != null) return t('tgShare', { g, pct: `${amount(pct)} %` });
    return null;
  };
  const items = c.tg3Items ?? [];
  const visible = all ? items : items.slice(0, 3);
  return (
    <div class="bb-tg">
      <p class="bb-tg-line bb-serif bb-num">
        {[part(3), part(2)].filter(Boolean).map((s, i) => (
          <span key={i} class={i === 0 && (c.tg3 ?? c.tg3Pct ?? 0) > 0 ? 'bb-tg-3' : undefined}>
            {s}
          </span>
        ))}
      </p>
      <p class="bb-small bb-muted">{t('tgExplain')}</p>
      {items.length > 0 && (
        <>
          <p class="bb-small bb-tg-lead">{t('tg3ItemsLead')}</p>
          <ul class="bb-tg-items">
            {visible.map((x, i) => {
              // "Bad, underetasje: Våtrommet må oppgraderes …" - the part, then the finding.
              const m = x.match(/^([^:]{2,70}):\s+(.+)$/s);
              return (
                <li key={i} data-bb-tip={x} data-bb-tip-if-cut>
                  {m && <span class="bb-tg-part">{m[1]}</span>}
                  <q>{m ? m[2] : x}</q>
                </li>
              );
            })}
          </ul>
          {items.length > 3 && (
            <button type="button" class="bb-link bb-small" onClick={() => setAll(!all)}>
              {all ? t('tgShowFewer') : t('tgShowAll', { n: items.length })}
            </button>
          )}
        </>
      )}
      <p class="bb-small bb-muted bb-tg-source">{t('tgSource')}</p>
    </div>
  );
}

export function ProspectusLink({ href }: { href: string }) {
  return (
    <div class="bb-prospectus">
      <a href={href} target="_blank" rel="noopener noreferrer" class="bb-prospectus-link">
        <FileText aria-hidden="true" />
        <span>{t('prospectusLink')}</span>
        <ExternalLink aria-hidden="true" class="bb-ext" />
      </a>
      <p class="bb-small bb-muted">{t('prospectusHint')}</p>
    </div>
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
      <dd data-bb-tip={value} data-bb-tip-if-cut>{value}</dd>
    </div>
  );
}

/** One big photo with arrows, in the quick look. A click opens the full viewer. */
function PeekPhotos({ photos, onOpen }: { photos: Gallery['photos']; onOpen: (uri: string) => void }) {
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [photos]);
  const p = photos[Math.min(i, photos.length - 1)];
  // Keep the photo on screen until the next one is ready, so moving between
  // homes or photos never flashes an empty frame.
  const [shown, setShown] = useState(p);
  useEffect(() => {
    if (p.uri === shown.uri) return;
    let alive = true;
    const img = new Image();
    img.src = finnImage(p.uri, 960) ?? '';
    const swap = () => alive && setShown(p);
    img.decode().then(swap, swap);
    return () => {
      alive = false;
    };
  }, [p.uri]);
  const step = (by: number) => setI((x) => (x + by + photos.length) % photos.length);
  return (
    <div class="bb-peek-photo">
      <button type="button" class="bb-peek-photo-open" aria-label={t('seeAllPhotos', { n: photos.length })} onClick={() => onOpen(p.uri)}>
        <FinnPhoto key={shown.uri} photo={shown} width={960} eager class="bb-peek-img" />
      </button>
      {photos.length > 1 && (
        <>
          <button type="button" class="bb-peek-nav bb-peek-nav--prev" aria-label={t('prevPhoto')} onClick={() => step(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" class="bb-peek-nav bb-peek-nav--next" aria-label={t('nextPhoto')} onClick={() => step(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
          <span class="bb-peek-count bb-num">{t('photoCount', { i: i + 1, n: photos.length })}</span>
        </>
      )}
    </div>
  );
}
