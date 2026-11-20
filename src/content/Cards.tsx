import { ArrowUpToLine, CalendarCheck, CalendarPlus, Check, Eye, EyeOff, NotebookPen, Tag, TrendingDown, Undo2, X } from 'lucide-preact';
import { createPortal } from 'preact/compat';
import { finnTopInset } from './finnChrome';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { monthlyCost } from '../lib/cost';
import { amount, date, kr, weekdayTime } from '../lib/format';
import { pick } from '../lib/explain';
import { fitMark } from '../lib/fit';
import { isInCalendar, upcoming } from '../lib/viewings';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import { t, tn } from '../lib/i18n';
import { fetchListingFacts } from '../lib/finn/fetch';
import { recordFacts, type ListingContext } from '../lib/store';

/** One listing page at a time, so we never hammer Finn. */
let fetchQueue: Promise<void> = Promise.resolve();
import type { Settings, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { NoteField, SaveToggle, TagMarks, TagPicker, Toast, UnsaveConfirm, type ToastState } from '../ui/components';
import { useListingsFor, useOpened } from '../ui/state';
import { CardRelisted, useRelistedFor } from './Relisted';

const roundUp = (n: number, step = 10) => Math.ceil(n / step) * step;

export interface CardSlot {
  /** finnkode */
  id: string;
  ctx: ListingContext;
  article: HTMLElement;
  mount: HTMLElement;
}

type PopKind = 'tags' | 'note' | 'reason' | 'viewings' | 'unsave';

interface Pop {
  kind: PopKind;
  slot: CardSlot;
  anchor: Element;
}

/**
 * One Preact tree drives the controls on every search result card. Each
 * card gets its own shadow root (so Finn's CSS can't reach in); popovers
 * live in a page-level overlay so card corners can't clip them.
 */
export function Cards(props: { slots: CardSlot[]; settings: Settings; overlay: HTMLElement }) {
  const book = useListingsFor(props.slots.map((s) => s.id));
  const opened = useOpened();
  const [pop, setPop] = useState<Pop>();
  const [toast, setToast] = useState<ToastState>();
  const [reveal, setReveal] = useState(false);
  const recorded = useRef(new Set<string>());
  const relisted = useRelistedFor(props.slots, book);

  // Keep followed listings up to date with what the search shows now, and
  // fill in the full facts (from the listing's own page) for homes that
  // entered the book from a card.
  const fetching = useRef(new Set<string>());
  useEffect(() => {
    if (!book) return;
    for (const s of props.slots) {
      const l = book.get(s.id);
      if (!l) continue;
      if (!recorded.current.has(s.id)) {
        recorded.current.add(s.id);
        recordFacts(s.id, s.ctx.facts, false);
      }
      if (!l.checkedAt && !fetching.current.has(s.id)) {
        fetching.current.add(s.id);
        fetchQueue = fetchQueue.then(async () => {
          const facts = await fetchListingFacts(s.ctx.url, s.id, s.ctx.kind);
          if (facts) await recordFacts(s.id, facts, true);
        });
      }
    }
  }, [props.slots, book]);

  // Mark struck cards so the page stylesheet can fold or hide them.
  const mode = reveal ? 'collapse' : props.settings.rejectedInResults;
  useLayoutEffect(() => {
    for (const s of props.slots) {
      const struck = book?.get(s.id)?.rejected;
      if (struck) s.article.setAttribute('data-bb-struck', mode);
      else s.article.removeAttribute('data-bb-struck');
    }
  }, [props.slots, book, mode]);

  if (!book) return null;
  const struckHere = props.slots.filter((s) => book.get(s.id)?.rejected).length;

  const open = (kind: PopKind, slot: CardSlot, el: Element) => {
    setPop((p) => (p && p.kind === kind && p.slot.id === slot.id ? undefined : { kind, slot, anchor: el }));
  };

  const unsave = async (slot: CardSlot) => {
    setPop(undefined);
    const copy = book.get(slot.id);
    if (!copy) return;
    await act.removeFromBook(slot.id);
    setToast({ message: t('removedFromBook'), action: { label: t('undo'), run: () => act.putBack(copy) } });
  };
  const toggleSave = (slot: CardSlot, el: Element) => {
    const l = book.get(slot.id);
    if (!l) {
      setPop(undefined);
      return act.saveHome(slot.ctx);
    }
    if (act.unsaveLoss(l)) open('unsave', slot, el);
    else unsave(slot);
  };

  return (
    <>
      {props.slots.map((slot) =>
        createPortal(
          <CardBar
            slot={slot}
            listing={book.get(slot.id)}
            relisted={relisted.get(slot.id)}
            openedAt={opened[slot.id]}
            settings={props.settings}
            active={pop?.slot.id === slot.id ? pop.kind : undefined}
            onOpen={(kind, el) => open(kind, slot, el)}
            onSave={(el) => toggleSave(slot, el)}
            onCalendar={(how, n) => setToast({ message: addedMessage(how, n) })}
            onStrike={async () => {
              setPop(undefined);
              const undo = await act.strikeUndoable(slot.ctx);
              setToast({
                message: t('struckToast'),
                action: { label: t('undo'), run: undo },
              });
            }}
          />,
          slot.mount,
        ),
      )}
      {createPortal(
        <>
          {pop && (
            <Popover pop={pop} onClose={() => setPop(undefined)}>
              {pop.kind === 'tags' && (
                <TagPicker
                  tags={props.settings.tags}
                  selected={book.get(pop.slot.id)?.tags ?? []}
                  onToggle={(id) => act.toggleTag(pop.slot.ctx, id)}
                  onCreate={async (tag) => {
                    await act.createTag(tag);
                    await act.toggleTag(pop.slot.ctx, tag.id);
                  }}
                />
              )}
              {pop.kind === 'note' && (
                <NoteField
                  autoFocus
                  kind={pop.slot.ctx.kind}
                  rows={5}
                  value={book.get(pop.slot.id)?.note ?? ''}
                  onSave={(note) => (book.has(pop.slot.id) || note) && act.setNote(pop.slot.ctx, note)}
                />
              )}
              {pop.kind === 'viewings' && (
                <ViewingPicker
                  slot={pop.slot}
                  listing={book.get(pop.slot.id)}
                  settings={props.settings}
                  onAdded={(how) => setToast({ message: addedMessage(how) })}
                />
              )}
              {pop.kind === 'unsave' && act.unsaveLoss(book.get(pop.slot.id)) && (
                <UnsaveConfirm autoFocus loss={act.unsaveLoss(book.get(pop.slot.id))!} onConfirm={() => unsave(pop.slot)} onCancel={() => setPop(undefined)} />
              )}
              {pop.kind === 'reason' && <ReasonForm slot={pop.slot} listing={book.get(pop.slot.id)} onDone={() => setPop(undefined)} />}
            </Popover>
          )}
          {struckHere > 0 && props.settings.rejectedInResults === 'hide' && (
            <button type="button" class="bb-hidden-count" onClick={() => setReveal((r) => !r)}>
              {reveal ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {tn('hiddenCountOne', 'hiddenCount', struckHere)}
              <span class="bb-link">{reveal ? t('hideStruck') : t('showStruck')}</span>
            </button>
          )}
          <Toast toast={toast} onDone={() => setToast(undefined)} />
        </>,
        props.overlay,
      )}
    </>
  );
}

function CardBar(props: {
  slot: CardSlot;
  listing: TrackedListing | undefined;
  /** The home in the book this card is a relisting of. */
  relisted?: TrackedListing;
  /** When you last opened this listing, if you did. */
  openedAt?: number;
  settings: Settings;
  active?: PopKind;
  onOpen: (kind: PopKind, el: Element) => void;
  onSave: (el: Element) => void;
  onStrike: () => void;
  onCalendar: (how: Settings['calendarLink'], n?: number) => void;
}) {
  const { slot, listing, settings } = props;
  const stop = (e: Event) => e.stopPropagation();

  if (listing?.rejected) {
    return (
      <div class="bb-card bb-card--struck" onClick={stop}>
        {/* Still a way in: a struck home may deserve a second look. */}
        <a
          class="bb-card-struck-title bb-struck"
          href={slot.ctx.url}
          onClick={(e) => {
            // Go to the listing ourselves: Finn's own handlers on the card
            // (favourite, login, router) must not get to swallow this click.
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            e.stopPropagation();
            location.assign(slot.ctx.url);
          }}
          data-bb-tip-title={t('struckOn', { date: date(listing.rejected.at) })} data-bb-tip={t('tipStruckLink')}>
          {listing.facts.title ?? slot.ctx.facts.title ?? listing.facts.address ?? slot.id}
        </a>
        <span class="bb-card-struck-meta">
          {listing.rejected.reason ? (
            <button type="button" class="bb-pen-reason bb-reason-btn" onClick={(e) => props.onOpen('reason', e.currentTarget)}>
              {listing.rejected.reason}
            </button>
          ) : (
            <button type="button" class="bb-link bb-small" onClick={(e) => props.onOpen('reason', e.currentTarget)}>
              {t('addReason')}
            </button>
          )}
          <button type="button" class="bb-btn bb-btn--quiet bb-btn--small" data-bb-tip={t('tipRestore')} onClick={() => act.restore(slot.ctx)}>
            <Undo2 aria-hidden="true" />
            {t('restore')}
          </button>
        </span>
      </div>
    );
  }

  const facts = listing ? { ...listing.facts, ...slot.ctx.facts } : slot.ctx.facts;
  const wantsMark = settings.markOverLimit || (settings.markOverBudget && settings.budgetMonthly > 0);
  const cost = settings.showCardCost || wantsMark ? monthlyCost(slot.ctx.kind, facts, listing?.overrides ?? {}, settings) : undefined;
  // A relisting already has its own line about the earlier price, so no drop or seen mark.
  const mark = fitMark(cost, facts, settings, props.relisted ? {} : { listing, openedAt: props.openedAt });
  const overBudget = mark?.kind === 'budget';
  const firstLine = listing?.note.trim().split('\n')[0];
  const viewings = upcoming(facts.viewings);
  const anyInCalendar = !!listing && viewings.some((v) => isInCalendar(listing, v));
  const budgetWhy = pick([`Over budsjettet ditt på ${kr(settings.budgetMonthly)} i måneden`, `Over your budget of ${kr(settings.budgetMonthly)} a month`]);
  const limitWhy = mark?.kind !== 'limit' && mark?.kind !== 'equity'
    ? ''
    : mark.kind === 'limit'
      ? pick([`Totalprisen er ${kr(roundUp(mark.over, 10_000))} over det inntekten og egenkapitalen din trolig holder til`, `The total price is ${kr(roundUp(mark.over, 10_000))} above what your income and equity likely stretch to`])
      : pick([`Du trenger trolig ${kr(roundUp(mark.over, 10_000))} mer i egenkapital`, `You likely need ${kr(roundUp(mark.over, 10_000))} more in equity`]);

  return (
    <div class="bb-card" onClick={stop}>
      <div class="bb-card-info">
        {listing && listing.tags.length > 0 && <TagMarks ids={listing.tags} tags={settings.tags} />}
        {props.relisted && <CardRelisted previous={props.relisted} kind={slot.ctx.kind} facts={slot.ctx.facts} />}
        {cost && !cost.incomplete && (settings.showCardCost || overBudget) && (
          <span class={`bb-card-cost${overBudget ? ' bb-card-cost--over' : ''}`} data-bb-tip={overBudget ? budgetWhy : t('monthlyCost')}>
            ≈ <span class="bb-num">{kr(cost.monthly, { round: 100 })}</span>
            <span class="bb-muted">{t('perMonth')}</span>
            {overBudget && (
              <span class="bb-card-over bb-num">
                {pick([`${amount(roundUp(mark.over))} over budsjettet`, `${amount(roundUp(mark.over))} over budget`])}
                <span class="bb-sr">. {budgetWhy}</span>
              </span>
            )}
          </span>
        )}
        {mark?.kind === 'drop' && (
          <span class="bb-card-drop" data-bb-tip={pick([`Prisen har gått ned ${kr(mark.by)} siden du begynte å følge boligen`, `The price has dropped ${kr(mark.by)} since you started following this home`])}>
            <TrendingDown aria-hidden="true" />
            {pick([`${kr(mark.by)} lavere enn da du fulgte den`, `${kr(mark.by)} lower than when you followed it`])}
          </span>
        )}
        {mark?.kind === 'seen' && (
          <span class="bb-card-seen" data-bb-tip={pick([`Du åpnet annonsen ${date(mark.at)}`, `You opened this listing on ${date(mark.at)}`])}>
            <Check aria-hidden="true" />
            {pick([`Du så på den ${date(mark.at)}`, `You looked at it ${date(mark.at)}`])}
          </span>
        )}
        {(mark?.kind === 'limit' || mark?.kind === 'equity') && (
          <span class="bb-card-limit" data-bb-tip={limitWhy}>
            <ArrowUpToLine aria-hidden="true" />
            {mark.kind === 'limit' ? pick(['Over det du kan kjøpe for', 'More than you can buy for']) : pick(['For lite egenkapital', 'Not enough equity'])}
            <span class="bb-sr">. {limitWhy}</span>
          </span>
        )}
        {firstLine && (
          <button type="button" class="bb-card-note" onClick={(e) => props.onOpen('note', e.currentTarget)} data-bb-tip={listing && listing.note.trim() !== firstLine ? listing.note : undefined}>
            {firstLine}
          </button>
        )}
      </div>
      <div class="bb-card-tools">
        {viewings.length === 1 && (
          <CalendarAction
            icon
            ctx={{ ...slot.ctx, facts }}
            viewing={viewings[0]}
            link={settings.calendarLink}
            note={listing?.note}
            inCalendar={anyInCalendar}
            onAdded={(how) => props.onCalendar(how)}
          />
        )}
        {viewings.length > 1 && (
          <button
            type="button"
            class="bb-icon-btn"
            aria-pressed={props.active === 'viewings' || anyInCalendar}
            aria-label={t('calPickViewing')}
            data-bb-tip={t('calPickViewing')}
            data-bb-cal="pick"
            onClick={(e) => props.onOpen('viewings', e.currentTarget)}
          >
            {anyInCalendar ? <CalendarCheck /> : <CalendarPlus />}
          </button>
        )}
        <SaveToggle icon saved={!!listing} onToggle={props.onSave} />
        <button
          type="button"
          class="bb-icon-btn"
          aria-pressed={props.active === 'tags' || (listing?.tags.length ?? 0) > 0}
          aria-label={t('tags')}
          data-bb-tip-title={t('tags')}
          data-bb-tip={t('tipTags')}
          onClick={(e) => props.onOpen('tags', e.currentTarget)}
        >
          <Tag />
        </button>
        <button
          type="button"
          class="bb-icon-btn"
          aria-pressed={props.active === 'note' || !!listing?.note}
          aria-label={t('note')}
          data-bb-tip-title={t('note')}
          data-bb-tip={t('tipNote')}
          onClick={(e) => props.onOpen('note', e.currentTarget)}
        >
          <NotebookPen />
        </button>
        <button type="button" class="bb-icon-btn bb-icon-btn--pen" aria-label={t('notInterested')} data-bb-tip-title={t('notInterested')} data-bb-tip={t('strikeHint')} onClick={props.onStrike}>
          <X />
        </button>
      </div>
    </div>
  );
}

/** When a card's home has more than one viewing: pick which one goes in the calendar. */
function ViewingPicker(props: { slot: CardSlot; listing?: TrackedListing; settings: Settings; onAdded: (how: Settings['calendarLink']) => void }) {
  const { slot, listing, settings } = props;
  const facts = listing ? { ...listing.facts, ...slot.ctx.facts } : slot.ctx.facts;
  return (
    <div class="bb-cal-pick">
      <p class="bb-h">{t('calPickViewing')}</p>
      <ul>
        {upcoming(facts.viewings).map((v) => {
          const added = !!listing && isInCalendar(listing, v);
          return (
            <li key={v.start}>
              <CalendarAction
                class="bb-btn bb-btn--quiet bb-cal-pick-btn"
                ctx={{ ...slot.ctx, facts }}
                viewing={v}
                link={settings.calendarLink}
                note={listing?.note}
                inCalendar={added}
                onAdded={props.onAdded}
              >
                <span class="bb-num">{weekdayTime(v.start)}</span>
                {added && <span class="bb-small bb-muted">{t('planInCalendar')}</span>}
              </CalendarAction>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReasonForm({ slot, listing, onDone }: { slot: CardSlot; listing?: TrackedListing; onDone: () => void }) {
  const [text, setText] = useState(listing?.rejected?.reason ?? '');
  const reasons = ['reasonLocation', 'reasonPrice', 'reasonLayout', 'reasonLight', 'reasonNoise', 'reasonCondition'] as const;
  const save = (r: string) => {
    act.setStrikeReason(slot.ctx, r.trim());
    onDone();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(text);
      }}
    >
      <div class="bb-reasons">
        {reasons.map((k) => (
          <button key={k} type="button" class="bb-reason" aria-pressed={text === t(k)} onClick={() => save(t(k))}>
            {t(k)}
          </button>
        ))}
      </div>
      <input
        class="bb-line-input"
        autoFocus
        value={text}
        placeholder={t('why')}
        maxLength={140}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
      />
    </form>
  );
}

/** A small sheet of paper pinned next to the button that opened it. */
function Popover(props: { pop: Pop; onClose: () => void; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>();

  const place = () => {
    const el = ref.current;
    if (!el) return;
    const a = props.pop.anchor.getBoundingClientRect();
    // Close once the button slides under Finn's top bar or off screen.
    const inset = finnTopInset();
    if (!a.width || a.bottom < inset || a.top > window.innerHeight) return props.onClose();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, a.right - w));
    const below = a.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(inset + 8, a.top - h - 6) : below;
    setPos({ top, left });
  };
  useLayoutEffect(place, [props.pop]);
  // Escape hands focus back to the button that opened the sheet.
  const closeToAnchor = () => {
    (props.pop.anchor as HTMLElement).focus?.({ preventScroll: true });
    props.onClose();
  };
  // Put the cursor where the user will type, once the sheet is in place.
  const placed = !!pos;
  useLayoutEffect(() => {
    if (placed) ref.current?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true });
  }, [placed, props.pop.kind, props.pop.slot.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeToAnchor();
    const onDown = (e: MouseEvent) => {
      // Our UI sits in closed shadow roots, so a page-level listener sees the
      // path only up to each host: test the hosts, not the nodes inside them.
      const el = ref.current;
      if (!el) return;
      const path = e.composedPath();
      const host = (el.getRootNode() as ShadowRoot).host;
      if (path.includes(el) || (host && path.includes(host))) return;
      if (path.some((n) => (n as HTMLElement).dataset?.boligbok === 'card')) return;
      props.onClose();
    };
    // Follow the card when the page scrolls instead of floating away from it.
    const onScroll = () => place();
    // Capture phase: our shadow roots stop key events from bubbling out to
    // Finn's page, so a bubbling listener here would never hear Escape.
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [props.onClose, props.pop]);

  return (
    <div
      ref={ref}
      class={`bb-pop bb-pop--${props.pop.kind}`}
      role="dialog"
      style={pos ? { top: `${pos.top}px`, left: `${pos.left}px` } : { opacity: 0, top: 0, left: 0 }}
    >
      {props.children}
    </div>
  );
}
