import { BookCheck, BookDashed, BookOpen, Landmark, ChevronRight, DraftingCompass, ExternalLink, FileText, Images, PanelRightClose, TriangleAlert, TrendingDown, TrendingUp, Undo2, X } from 'lucide-preact';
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
import { NoteField, StrikeForm, TagPicker, Toast, type ToastState } from '../ui/components';
import { CostLedger } from '../ui/CostLedger';
import { FinnPhoto, GalleryDialog, type GalleryTab, type PhotoActions } from '../ui/Gallery';
import type { Gallery } from '../lib/finn/media';
import { finnPhotoClicks } from './photoClicks';
import { safeLinkUrl } from '../lib/sanitize';
import type { ConditionFacts } from '../lib/types';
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

export function Panel({ ctx, settings, gallery }: { ctx: ListingContext; settings: Settings; gallery?: Gallery }) {
  const stored = useListing(ctx.id);
  const [striking, setStriking] = useState(false);
  const [showGallery, setShowGallery] = useState<{ tab: GalleryTab; open?: string }>();
  const [toast, setToast] = useState<ToastState>();
  const open = settings.panelOpen;
  // The page's room for the panel (main.tsx and room.css read this).
  useEffect(() => {
    document.documentElement.setAttribute('data-bb-panel', open ? 'open' : 'closed');
  }, [open]);
  // While the panel is on screen, the placeholder paper is not needed.
  const drawn = stored !== null;
  useEffect(() => {
    if (!drawn) return;
    document.documentElement.setAttribute('data-bb-panel-live', '');
    return () => document.documentElement.removeAttribute('data-bb-panel-live');
  }, [drawn]);

  // A click on one of Finn's own photos opens it in our viewer instead.
  useEffect(() => {
    if (!settings.photoViewer || !gallery) return;
    return finnPhotoClicks(gallery, (tab, uri) => setShowGallery({ tab, open: uri }));
  }, [gallery, settings.photoViewer]);
  const tagsRef = useRef<HTMLElement>(null);
  const noteRef = useRef<HTMLElement>(null);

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
        title={t('openPanel')}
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
  const condition = ctx.kind === 'buy' ? facts.condition : undefined;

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
          {!struck && <SavedLine saved={!!listing} tagsRef={tagsRef} noteRef={noteRef} />}
        </div>
        <div class="bb-p-tools">
          <button type="button" class="bb-icon-btn" title={t('openBook')} aria-label={t('openBook')} onClick={() => act.openDashboard()}>
            <BookOpen />
          </button>
          <button
            type="button"
            class="bb-icon-btn"
            title={t('tuckAway')}
            aria-label={t('tuckAway')}
            onClick={() => {
              setStriking(false);
              saveSettings({ panelOpen: false });
            }}
          >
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

        <section class="bb-p-sec" ref={tagsRef}>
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

        <section class="bb-p-sec" ref={noteRef}>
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
                    <button type="button" class="bb-pin" title={p.caption || t('openPinned')} aria-label={`${t('openPinned')}${p.caption ? `: ${p.caption}` : ''}`} onClick={() => setShowGallery({ tab: plans.some((x) => x.uri === p.uri) ? 'plans' : 'photos', open: p.uri })}>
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
      {galleryDialog}
    </aside>
  );
}

/**
 * Whether this home is saved, said plainly in the panel's header every time,
 * not just on a first visit. There is no separate save button: tagging the
 * home or writing a note saves it, and the two words jump to those fields.
 */
function SavedLine(props: { saved: boolean; tagsRef: { current: HTMLElement | null }; noteRef: { current: HTMLElement | null } }) {
  if (props.saved) {
    return (
      <p class="bb-p-saved is-saved">
        <BookCheck aria-hidden="true" />
        {t('savedInBook')}
      </p>
    );
  }
  const jump = (ref: { current: HTMLElement | null }, sel: string) => {
    const sec = ref.current;
    if (!sec) return;
    sec.scrollIntoView({ block: 'center', behavior: 'smooth' });
    sec.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    sec.classList.remove('bb-flash');
    void sec.offsetWidth;
    sec.classList.add('bb-flash');
  };
  // Keep the punctuation after a link word on the same line as the word.
  const glue = (s: string) => /^([,.;:]*)([\s\S]*)$/.exec(s) as unknown as [string, string, string];
  const [before, rest = ''] = t('howToSave').split('{tag}');
  const [middleRaw, afterRaw = ''] = rest.split('{note}');
  const [, tagPunct, middle] = glue(middleRaw);
  const [, notePunct, after] = glue(afterRaw);
  return (
    <div class="bb-p-saved">
      <p>
        <BookDashed aria-hidden="true" />
        <strong>{t('notSavedYet')}</strong>
      </p>
      <p class="bb-p-saved-how">
        {before}
        <span class="bb-nowrap">
          <button type="button" class="bb-link" onClick={() => jump(props.tagsRef, 'button')}>
            {t('howToSaveTag')}
          </button>
          {tagPunct}
        </span>
        {middle}
        <span class="bb-nowrap">
          <button type="button" class="bb-link" onClick={() => jump(props.noteRef, 'textarea, input')}>
            {t('howToSaveNote')}
          </button>
          {notePunct}
        </span>
        {after}
      </p>
    </div>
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
                <li key={i} title={x}>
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
      <dd title={value}>{value}</dd>
    </div>
  );
}
