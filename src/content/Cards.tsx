import { ArrowUpToLine, Calculator, CalendarCheck, CalendarPlus, CalendarX2, Check, Columns3, Eye, FileSearchCorner, NotebookPen, Tag, TrendingDown, TrendingUp, TriangleAlert, Undo2, X } from 'lucide-preact';
import { createPortal, memo } from 'preact/compat';
import { finnTopInset } from './finnChrome';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { monthlyCost } from '../lib/cost';
import { amount, date, kr, sqm, weekdayTime } from '../lib/format';
import { pick } from '../lib/explain';
import { fitNotes, limitMark, type FitNote } from '../lib/fit';
import { financesUnknown } from '../lib/finance';
import { monthSplit } from '../lib/month';
import { equityTip } from '../ui/equityTip';
import { MonthBar, monthTip, shown, verdictShort } from '../ui/MonthBar';
import { isInCalendar, PLANNED_KEY, upcoming, viewingClash } from '../lib/viewings';
import { browser } from 'wxt/browser';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import { countWord, t, tn } from '../lib/i18n';
import { fetchListingFacts } from '../lib/finn/fetch';
import { recordFacts, saveSettings, type ListingContext } from '../lib/store';

/**
 * One listing page at a time, with a short pause after each, so a search page
 * showing many saved homes (say, right after restoring a backup) never sends
 * Finn a burst of requests. The first read still starts at once.
 */
let fetchQueue: Promise<void> = Promise.resolve();
const FETCH_GAP_MS = 1500;
import type { Settings, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { NoteField, SaveToggle, TagMarks, TagPicker, Toast, UnsaveConfirm, type ToastState } from '../ui/components';
import { useListingsFor, useOpened } from '../ui/state';
import { CompareTray, MAX_PICKS, type Pick } from './CompareTray';
import { release, setKeyHandler } from './keys';
import { Peek } from './Peek';
import { usePage } from './pages';
import { WatchAsk } from '../ui/WatchAsk';
import { SkimKeys } from './SkimKeys';
import { BookRibbon } from './BookRibbon';
import { CardRelisted, useRelistedFor } from './Relisted';
import { CardPhotos, notePointer, photoClick, stepCardPhoto } from './CardPhotos';
import { CardViewer } from './CardViewer';
import { TwinAsk } from './TwinAsk';
import { CalendarAskHost } from '../ui/CalendarAsk';

/**
 * The cards whose photo arrows are set up: each card the first time the
 * pointer comes over it or focus moves into it, and the card the keys are on.
 * Cards nobody goes near never get the extra root.
 */
function usePhotoMounts(slots: CardSlot[], focusId: string | undefined): [CardSlot, HTMLElement][] {
  const [made, setMade] = useState<Map<CardSlot, HTMLElement>>(() => new Map());
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const ensure = (slot: CardSlot | undefined) => {
    if (!slot) return;
    setMade((m) => {
      if (m.has(slot)) return m;
      const mount = slot.photo();
      if (!mount) return m;
      return new Map(m).set(slot, mount);
    });
  };
  useEffect(() => {
    const byArticle = new Map(slots.map((s) => [s.article, s]));
    const onEnter = (e: Event) => {
      const article = (e.target as Element | null)?.closest?.('article');
      const slot = article && byArticle.get(article as HTMLElement);
      if (slot && !made.has(slot)) {
        if (e instanceof PointerEvent) notePointer(e);
        ensure(slot);
      }
    };
    document.addEventListener('pointerover', onEnter, { capture: true, passive: true });
    document.addEventListener('focusin', onEnter, true);
    return () => {
      document.removeEventListener('pointerover', onEnter, true);
      document.removeEventListener('focusin', onEnter, true);
    };
  }, [slots, made]);
  useEffect(() => ensure(slots.find((s) => s.id === focusId)), [focusId, slots]);
  // Forget cards that have left the page.
  useEffect(() => {
    const here = new Set(slots);
    setMade((m) => ([...m.keys()].every((s) => here.has(s)) ? m : new Map([...m].filter(([s]) => here.has(s)))));
  }, [slots]);
  return slots.flatMap((s) => {
    const m = made.get(s);
    return m && m.isConnected ? [[s, m] as [CardSlot, HTMLElement]] : [];
  });
}

const roundUp = (n: number, step = 10) => Math.ceil(n / step) * step;
/** A rough amount for a tooltip, never below the real one: to 1 000 kr under 100 000, else to 10 000. */
const roughUp = (n: number) => roundUp(n, n < 100_000 ? 1_000 : 10_000);

/** Kept for the whole tab, so the picks survive Finn's in-page moves between result pages. */
let keptPicks: Pick[] = [];


export interface CardSlot {
  /** finnkode */
  id: string;
  ctx: ListingContext;
  article: HTMLElement;
  mount: HTMLElement;
  /** The root for the photo arrows, made on first call; undefined when the card has no photo we can use. */
  photo: () => HTMLElement | undefined;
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
  const [picks, setPicksState] = useState<Pick[]>(keptPicks);
  const planned = usePlannedIds();
  // Only the homes this page needs: the cards on it, the compare picks (which
  // can come from an earlier result page) and the few homes with a viewing in
  // the calendar (for clash marks). Never the whole book: it can hold
  // thousands of homes, and reading it all costs a search page 100+ ms.
  const book = useListingsFor(unique([...props.slots.map((s) => s.id), ...picks.map((p) => p.id), ...planned]));
  const opened = useOpened();
  const [pop, setPop] = useState<Pop>();
  const [toast, setToast] = useState<ToastState>();
  const recorded = useRef(new Set<string>());
  const relisted = useRelistedFor(props.slots, book);
  const [peekId, setPeekId] = useState<string>();
  const [focusId, setFocusId] = useState<string>();
  const [viewer, setViewer] = useState<{ slot: CardSlot; open: string | undefined }>();
  const openViewer = useMemo(() => (slot: CardSlot, open: string | undefined) => setViewer({ slot, open }), []);
  const photos = usePhotoMounts(props.slots, focusId);
  // With nothing in Økonomi the monthly cost is built on example numbers.
  // One card says so, the first home for sale still in play, never all.
  const inviteId = financesUnknown(props.settings)
    ? props.slots.find((s) => s.ctx.kind === 'buy' && !book?.get(s.id)?.rejected)?.id
    : undefined;
  // A click on a card's photo opens the photo viewer (CardPhotos.tsx photoClick).
  const slotsRef = useRef(props.slots);
  slotsRef.current = props.slots;
  const photoViewer = props.settings.photoViewer;
  useEffect(() => {
    if (!photoViewer) return;
    const onClick = (e: MouseEvent) => {
      const article = (e.target as Element | null)?.closest?.('article');
      const slot = article && slotsRef.current.find((s) => s.article === article);
      if (slot) photoClick(e, slot, openViewer);
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [photoViewer, openViewer]);
  const seenHere = useRef(new Set<string>());
  // The first home that goes into the book from this page asks whether to
  // keep an eye on saved homes (once; see WatchAsk).
  const [askWatch, setAskWatch] = useState(false);
  const asked = props.settings.autoCheckAsked;
  useEffect(() => {
    if (asked) return;
    const onChanged = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => {
      if (area !== 'local') return;
      const added = Object.entries(changes).some(
        ([k, c]) => k.startsWith('listing:') && !c.oldValue && !!c.newValue && !(c.newValue as { rejected?: unknown }).rejected,
      );
      if (added) setAskWatch(true);
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [asked]);
  const setPicks = (next: Pick[]) => {
    keptPicks = next;
    setPicksState(next);
  };
  const lastUndo = useRef<() => Promise<unknown>>();
  // Card buttons call through this, so the callbacks a card gets never change
  // and a card re-renders only when its own home does (CardBar is memo'd):
  // Next and previous then repaint two cards, not fifty.
  const cardActs = useRef<CardActions>();
  const acts = useMemo<CardActions>(
    () => ({
      open: (kind, slot, el) => cardActs.current?.open(kind, slot, el),
      save: (slot, el) => cardActs.current?.save(slot, el),
      calendar: (how, n) => cardActs.current?.calendar(how, n),
      strike: (slot) => cardActs.current?.strike(slot),
      peek: (slot) => cardActs.current?.peek(slot),
      pick: (slot) => cardActs.current?.pick(slot),
    }),
    [],
  );

  // Which cards' viewings clash with one already in the calendar. Worked out
  // once per change, not on every render of every card.
  const clashes = useMemo(() => {
    const out = new Map<string, TrackedListing>();
    const homes = planned.map((id) => book?.get(id)).filter((l): l is TrackedListing => !!l);
    if (!homes.length) return out;
    for (const s of props.slots) {
      const c = viewingClash(s.ctx.facts.viewings, homes, s.id);
      if (c) out.set(s.id, c);
    }
    return out;
  }, [props.slots, planned, book]);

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
          await new Promise((r) => setTimeout(r, FETCH_GAP_MS + Math.random() * FETCH_GAP_MS));
        });
      }
    }
  }, [props.slots, book]);

  // Mark struck cards so the page stylesheet folds them to a thin line.
  useLayoutEffect(() => {
    for (const s of props.slots) {
      const struck = book?.get(s.id)?.rejected;
      if (struck) s.article.setAttribute('data-bb-struck', 'collapse');
      else s.article.removeAttribute('data-bb-struck');
    }
  }, [props.slots, book]);

  // The card the keys are on gets an ink outline (main.tsx page style).
  useEffect(() => {
    const slot = props.slots.find((s) => s.id === focusId);
    slot?.article.setAttribute('data-bb-kbd', '');
    return () => slot?.article.removeAttribute('data-bb-kbd');
  }, [focusId, props.slots]);

  // A home that leaves the page closes its quick look.
  useEffect(() => {
    if (peekId && !props.slots.some((s) => s.id === peekId)) setPeekId(undefined);
  }, [props.slots, peekId]);

  const keyState = useRef({ props, book, pop, peekId, focusId, picks });
  keyState.current = { props, book, pop, peekId, focusId, picks };
  const onKeyRef = useRef<(e: KeyboardEvent) => void>();
  useEffect(() => {
    setKeyHandler((e) => onKeyRef.current?.(e));
    return () => setKeyHandler(undefined);
  }, []);

  const togglePick = (slot: CardSlot) => {
    const cur = keptPicks;
    if (cur.some((p) => p.id === slot.id)) return setPicks(cur.filter((p) => p.id !== slot.id));
    if (cur.length >= MAX_PICKS) return setToast({ message: t('trayFull') });
    const img = slot.article.querySelector<HTMLImageElement>('img:not([alt*="logo" i])');
    setPicks([...cur, { id: slot.id, ctx: slot.ctx, img: img?.currentSrc || img?.src }]);
  };

  const ruleOut = async (slot: CardSlot) => {
    setPop(undefined);
    const undo = await act.strikeUndoable(slot.ctx);
    lastUndo.current = undo;
    setToast({ message: t('struckToast'), action: { label: t('undo'), run: undo } });
  };

  /**
   * Brings a card to the top of the results, just under Finn's bar. Checked
   * again once the scroll has settled: a ruled-out card above may fold
   * mid-scroll and Finn's bar shows on the way up, and either would leave the
   * card half off the screen.
   */
  const scrollFix = useRef(0);
  const scrollToCard = (article: Element) => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const off = () => article.getBoundingClientRect().top - (finnTopInset() + 16);
    const go = (behavior: ScrollBehavior) => {
      const d = off();
      if (Math.abs(d) > 2) window.scrollBy({ top: d, behavior });
    };
    go(reduce ? 'auto' : 'smooth');
    const run = ++scrollFix.current;
    let tries = 0;
    const settle = () => {
      if (run !== scrollFix.current || tries++ > 3) return;
      if (Math.abs(off()) <= 8) return;
      go('auto');
      setTimeout(settle, 250);
    };
    setTimeout(settle, reduce ? 120 : 650);
  };

  /** Moves the keys to the next (+1) or previous (-1) home that is not ruled out. */
  const lastMove = useRef(0);
  const move = (by: 1 | -1, before?: Promise<unknown>, folding?: Element) => {
    const { props: p, book: b, peekId: pk, focusId: f } = keyState.current;
    const list = browsable(p.slots, b);
    if (!list.length) return;
    const from = f ?? pk;
    const top = finnTopInset();
    const onScreen = (s: CardSlot) => {
      const r = s.article.getBoundingClientRect();
      return r.bottom > top + 40 && r.top < window.innerHeight - 40;
    };
    let i = from ? list.findIndex((s) => s.id === from) : -1;
    let next: CardSlot | undefined;
    // With the quick look open you read the home there, not on the page: go
    // on from it wherever the page is.
    // While our own scroll to the last home is still running, that home may be
    // off screen for a moment: quick presses go on from it too.
    const ours = Date.now() - lastMove.current < 1200;
    if (i >= 0 && (pk || ours || onScreen(list[i]))) next = list[Math.max(0, Math.min(list.length - 1, i + by))];
    else {
      // Nothing picked, or the picked home was scrolled out of sight: carry on
      // from what is on screen now instead of jumping back to it: either key
      // takes the top home mostly in view, so the page hardly moves.
      const mid = (s: CardSlot) => {
        const r = s.article.getBoundingClientRect();
        return (r.top + r.bottom) / 2;
      };
      next = list.find((s) => mid(s) > top) ?? list[list.length - 1];
    }
    lastMove.current = Date.now();
    setFocusId(next.id);
    seenHere.current.add(next.id);
    if (pk) setPeekId(next.id);
    if (!before) return scrollToCard(next.article);
    // Ruling out: wait for that card to fold first, so the scroll is measured
    // on the page as it will look.
    const end = Date.now() + 800;
    const folded = () => !folding || folding.hasAttribute('data-bb-struck') || Date.now() > end;
    before.finally(() => {
      const wait = () => (folded() ? requestAnimationFrame(() => scrollToCard(next.article)) : requestAnimationFrame(wait));
      wait();
    });
  };

  const onKey = (e: KeyboardEvent) => {
    const undoCombo = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z';
    if ((e.ctrlKey || e.metaKey || e.altKey) && !undoCombo) return;
    const { props: p, book: b, pop: open, peekId: pk, focusId: f } = keyState.current;
    const slot = p.slots.find((s) => s.id === (f ?? pk));
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const take = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (key === 'Escape') {
      if (open || e.defaultPrevented) return;
      if (pk) return (take(), setPeekId(undefined));
      if (f) return (take(), setFocusId(undefined));
      return;
    }
    // Next and previous: Up and Down by default, J and K if chosen in Settings.
    const jk = p.settings.skimKeys === 'jk';
    const step = jk ? (key === 'j' ? 1 : key === 'k' ? -1 : 0) : !e.shiftKey && !ownsArrows(e) ? (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0) : 0;
    if (step) return (take(), release(e), move(step));
    // Left and right step through the photos of the card the keys are on,
    // else the one under the pointer, else the first on screen; never the
    // page sideways (a wide ad can give Finn's page a sideways scrollbar).
    // An arrow with focus handles its own, see CardPhotos.
    if ((key === 'ArrowLeft' || key === 'ArrowRight') && !e.shiftKey && !e.defaultPrevented && !ownsArrows(e)) {
      const list = browsable(p.slots, b);
      const top = finnTopInset();
      const on =
        list.find((s) => s.id === f) ??
        list.find((s) => s.article.matches(':hover')) ??
        list.find((s) => {
          const r = s.article.getBoundingClientRect();
          return r.bottom > top + 40 && r.top < window.innerHeight;
        });
      if (!on) return;
      take();
      if (on.id !== f) {
        setFocusId(on.id);
        seenHere.current.add(on.id);
      }
      return stepCardPhoto(on.id, key === 'ArrowLeft' ? -1 : 1);
    }
    if (key === '?') return (take(), saveSettings({ keysCardOpen: !p.settings.keysCardOpen }));
    // Undo is Cmd+Z (Mac) or Ctrl+Z, and plain Z too. Never inside a text
    // field: keys.ts doesn't pass those on, so the browser's text undo works.
    if (key === 'z' && !e.shiftKey) {
      take();
      const undo = lastUndo.current;
      lastUndo.current = undefined;
      if (undo) undo();
      else setToast({ message: t('skimNothingToUndo') });
      return;
    }
    if (!slot || !f) return;
    if (key === ' ') return (take(), setPeekId((x) => (x === slot.id ? undefined : slot.id)));
    if (key === 'Enter') return (take(), location.assign(slot.ctx.url));
    if (key === 'l') return (take(), toggleSave(slot, slot.article));
    // N writes a note on the home, in the card's own note sheet.
    if (key === 'n') {
      take();
      release(e);
      const anchor = slot.mount.querySelector<HTMLElement>('[data-bb-act="note"]') ?? slot.mount;
      // Right after next or previous the card may still be scrolling in, and
      // a sheet whose button is off screen closes at once: wait until it shows.
      const end = Date.now() + 1200;
      const show = () => {
        const r = anchor.getBoundingClientRect();
        const seen = r.width > 0 && r.top >= finnTopInset() && r.bottom <= window.innerHeight;
        if (seen || Date.now() > end) setPop({ kind: 'note', slot, anchor });
        else requestAnimationFrame(show);
      };
      return show();
    }
    if (key === 'c') return (take(), togglePick(slot));
    if (key === 'x') {
      take();
      if (b?.get(slot.id)?.rejected) return;
      release(e);
      return move(1, ruleOut(slot), slot.article);
    }
    if (/^[1-9]$/.test(key)) {
      const tag = p.settings.tags[Number(key) - 1];
      if (tag) return (take(), act.toggleTag(slot.ctx, tag.id));
    }
  };

  if (!book) return null;
  const peekSlot = peekId ? props.slots.find((s) => s.id === peekId) : undefined;
  // The homes just before and after, so their first photo (and, while the
  // quick look is open, their page) is ready when you move to it.
  const peekAround = (() => {
    if (!peekSlot) return [];
    const list = browsable(props.slots, book);
    const i = list.findIndex((x) => x.id === peekSlot.id);
    return i < 0 ? [] : [list[i + 1], list[i - 1]].filter((x): x is CardSlot => !!x);
  })();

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
  onKeyRef.current = onKey;
  cardActs.current = {
    open: (kind, slot, el) => open(kind, slot, el),
    save: (slot, el) => toggleSave(slot, el),
    calendar: (how, n) => setToast({ message: addedMessage(how, n) }),
    strike: (slot) => ruleOut(slot),
    peek: (slot) => {
      setFocusId(slot.id);
      seenHere.current.add(slot.id);
      setPeekId((x) => (x === slot.id ? undefined : slot.id));
    },
    pick: (slot) => togglePick(slot),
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
            on={acts}
            clash={clashes.get(slot.id)}
            peeking={peekId === slot.id}
            picked={picks.some((p) => p.id === slot.id)}
            invite={inviteId === slot.id}
          />,
          slot.mount,
        ),
      )}
      {photos.map(([slot, mount]) =>
        createPortal(<CardPhotos key={slot.id} slot={slot} picks={book.get(slot.id)?.photos} keys={focusId === slot.id} wide={props.settings.twinPhotos === 'one'} onOpen={props.settings.photoViewer ? openViewer : undefined} />, mount),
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
                  onDone={() => setPop(undefined)}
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
          {viewer && <CardViewer key={viewer.slot.id} slot={viewer.slot} open={viewer.open} listing={book.get(viewer.slot.id)} onClose={() => setViewer(undefined)} />}
          {peekSlot && (
            <Peek key="peek" slot={peekSlot} around={peekAround} settings={props.settings} listing={book.get(peekSlot.id)} onClose={() => setPeekId(undefined)} />
          )}
          <BookRibbon cards={props.slots.length} />
          <SkimKeys
            open={props.settings.keysCardOpen}
            jk={props.settings.skimKeys === 'jk'}
            seen={seenHere.current.size}
            total={props.slots.filter((s) => !book.get(s.id)?.rejected).length}
            trayOpen={picks.length > 0}
            onToggle={(open) => saveSettings({ keysCardOpen: open })}
          />
          <CompareTray
            picks={picks}
            book={book}
            settings={props.settings}
            full={picks.length >= MAX_PICKS}
            onRemove={(id) => setPicks(keptPicks.filter((p) => p.id !== id))}
            onClear={() => setPicks([])}
            onOpen={async () => {
              const ids = keptPicks.map((p) => p.id);
              for (const p of keptPicks) if (!book.has(p.id)) await act.saveHome(p.ctx);
              act.openDashboard(`compare=${ids.join(',')}`);
            }}
          />
          <CalendarAskHost />
          {props.settings.twinPhotos === 'ask' && <TwinAsk slots={props.slots.filter((s) => !book.get(s.id)?.rejected)} paused={!!peekSlot || !!pop} />}
          {askWatch && !asked && !peekSlot && <WatchAsk variant="toast" kind={props.slots[0]?.ctx.kind} onAnswered={(message) => setToast({ message })} />}
          <Toast toast={toast} onDone={() => setToast(undefined)} />
        </>,
        props.overlay,
      )}
    </>
  );
}

interface CardActions {
  open: (kind: PopKind, slot: CardSlot, el: Element) => void;
  save: (slot: CardSlot, el: Element) => void;
  calendar: (how: Settings['calendarLink'], n?: number) => void;
  strike: (slot: CardSlot) => void;
  peek: (slot: CardSlot) => void;
  pick: (slot: CardSlot) => void;
}

const unique = (ids: string[]) => [...new Set(ids)];

/** The finnkoder of homes with a viewing in the calendar (index kept by the background). */
function usePlannedIds(): string[] {
  const [ids, set] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const take = (v: unknown) => {
      if (!Array.isArray(v)) return;
      const next = v.filter((x): x is string => typeof x === 'string');
      set((prev) => (prev.join() === next.join() ? prev : next));
    };
    browser.storage.local.get(PLANNED_KEY).then((r) => alive && take(r[PLANNED_KEY]));
    const onChanged = (c: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && c[PLANNED_KEY]) take(c[PLANNED_KEY].newValue ?? []);
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      alive = false;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, []);
  return ids;
}

const CardBar = memo(function CardBar(props: {
  slot: CardSlot;
  listing: TrackedListing | undefined;
  /** The home in the book this card is a relisting of. */
  relisted?: TrackedListing;
  /** When you last opened this listing, if you did. */
  openedAt?: number;
  settings: Settings;
  active?: PopKind;
  on: CardActions;
  /** A planned viewing of another home at the same time as this card's. */
  clash?: TrackedListing;
  peeking: boolean;
  picked: boolean;
  /** Ask, quietly, for the user's own numbers (see Cards inviteId). */
  invite?: boolean;
}) {
  const { slot, listing, settings, on } = props;
  const stop = (e: Event) => e.stopPropagation();
  const page = usePage(slot.id);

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
          data-bb-tip={t('struckOn', { date: date(listing.rejected.at) })}>
          {listing.facts.title ?? slot.ctx.facts.title ?? listing.facts.address ?? slot.id}
        </a>
        <span class="bb-card-struck-meta">
          {listing.rejected.reason ? (
            <button type="button" class="bb-pen-reason bb-reason-btn" onClick={(e) => on.open('reason', slot, e.currentTarget)}>
              {listing.rejected.reason}
            </button>
          ) : (
            <button type="button" class="bb-link bb-small" onClick={(e) => on.open('reason', slot, e.currentTarget)}>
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

  // The same layering as the panel: what's saved, then the card, then the listing page once read.
  const facts = { ...(listing?.facts ?? {}), ...slot.ctx.facts, ...(page?.facts ?? {}) };
  const cost = monthlyCost(slot.ctx.kind, facts, listing?.overrides ?? {}, settings);
  // A relisting already has its own line about the earlier price, so no drop or seen mark.
  // The first line keeps the one money mark; the second line says how the home fits.
  const mark = limitMark(cost, facts, settings);
  const notes = fitNotes(facts, settings, props.relisted ? { clash: props.clash } : { listing, openedAt: props.openedAt, clash: props.clash });
  const limited = mark?.kind === 'limit' || mark?.kind === 'equity';
  const month = monthSplit(cost, settings);
  const firstLine = listing?.note.trim().split('\n')[0];
  const viewings = upcoming(facts.viewings);
  const anyInCalendar = !!listing && viewings.some((v) => isInCalendar(listing, v));
  // Buying together, the pay, the loan and the equity are both buyers'.
  const we = settings.together;
  const limitWhy = mark?.kind !== 'limit' && mark?.kind !== 'equity'
    ? ''
    : mark.kind === 'limit'
      ? pick([
          `Totalprisen er ${kr(roughUp(mark.over))} over det banken låner ${we ? 'dere' : 'deg'} pluss egenkapitalen ${we ? 'deres' : 'din'}`,
          `The total price is ${kr(roughUp(mark.over))} above what the bank lends you plus your equity`,
        ])
      : pick([`${we ? 'Dere' : 'Du'} trenger trolig ${kr(roughUp(mark.over))} mer i egenkapital`, `You likely need ${kr(roughUp(mark.over))} more in equity`]);

  return (
    <div class="bb-card" onClick={stop}>
      <div class="bb-card-info">
        {listing && listing.tags.length > 0 && <TagMarks ids={listing.tags} tags={settings.tags} />}
        {props.relisted && <CardRelisted previous={props.relisted} kind={slot.ctx.kind} facts={slot.ctx.facts} />}
        {cost && !cost.incomplete && (
          <span class="bb-card-cost">
            ≈ <span class="bb-num">{kr(cost.monthly, { round: 100 })}</span>
            <span class="bb-muted">{t('perMonth')}</span>
          </span>
        )}
        {month && (
          <span class="bb-card-month" tabIndex={0} {...monthTip(month, cost!)}>
            <MonthBar m={month} muted={limited} />
            <span class={`bb-card-left bb-num${limited ? ' bb-muted' : month.verdict === 'tight' ? ' bb-card-left--tight' : ''}`}>
              {shown(month).left < 0
                ? pick([`${amount(-shown(month).left)} for lite`, `${amount(-shown(month).left)} short`])
                : pick([`${kr(shown(month).left)} til overs`, `${kr(shown(month).left)} left over`])}
            </span>
          </span>
        )}
        {limited && (
          <span class="bb-card-limit" {...(mark.kind === 'equity' && cost?.kind === 'buy' ? equityTip(cost, we) : { 'data-bb-tip': limitWhy })}>
            <ArrowUpToLine aria-hidden="true" />
            {mark.kind === 'limit' ? pick(['Over det du kan kjøpe for', 'More than you can buy for', 'Over det dere kan kjøpe for']) : pick(['For lite egenkapital', 'Not enough equity'])}
            <span class="bb-sr">. {limitWhy}</span>
          </span>
        )}
        {!limited && month?.verdict && (
          <span class={`bb-card-verdict bb-card-verdict--${month.verdict}`}>
            {month.verdict === 'tight' ? <TriangleAlert aria-hidden="true" /> : <TrendingUp aria-hidden="true" />}
            {verdictShort(month)}
          </span>
        )}
        {props.invite && (
          <button
            type="button"
            class="bb-card-invite"
            data-bb-tip={pick([
              'Svar på noen få spørsmål i Økonomi, så ser du hva hver bolig koster deg i måneden, rett her i søket.',
              'Answer a few questions in Finances to see what each home costs you a month, right here in the search.',
            ])}
            onClick={() => void act.openDashboard('money=start')}
          >
            <Calculator aria-hidden="true" />
            {cost && !cost.incomplete
              ? pick(['Regn med dine tall', 'Use your own numbers'])
              : pick(['Hva koster den deg i måneden?', 'What would it cost you a month?'])}
          </button>
        )}
        {firstLine && (
          <button type="button" class="bb-card-note" onClick={(e) => on.open('note', slot, e.currentTarget)} data-bb-tip={listing && listing.note.trim() !== firstLine ? listing.note : undefined}>
            {firstLine}
          </button>
        )}
      </div>
      <div class="bb-card-tools">
        <button
          type="button"
          class="bb-icon-btn"
          aria-pressed={props.peeking}
          aria-label={t('quickLook')}
          data-bb-tip-title={t('quickLook')}
          data-bb-tip={t('tipQuickLook')}
          data-bb-peek-btn=""
          onClick={() => on.peek(slot)}
        >
          <FileSearchCorner />
        </button>
        <SaveToggle icon saved={!!listing} onToggle={(el) => on.save(slot, el)} />
        <button
          type="button"
          class="bb-icon-btn"
          aria-pressed={props.picked}
          aria-label={t('compare')}
          data-bb-tip-title={t('compare')}
          data-bb-tip={t('tipCompareCard')}
          data-bb-pick-btn=""
          onClick={() => on.pick(slot)}
        >
          <Columns3 />
        </button>
        <button
          type="button"
          class="bb-icon-btn"
          aria-pressed={props.active === 'tags' || (listing?.tags.length ?? 0) > 0}
          aria-label={t('tags')}
          data-bb-tip-title={t('tags')}
          data-bb-tip={t('tipTags')}
          onClick={(e) => on.open('tags', slot, e.currentTarget)}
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
          data-bb-act="note"
          onClick={(e) => on.open('note', slot, e.currentTarget)}
        >
          <NotebookPen />
        </button>
        {viewings.length === 1 && (
          <CalendarAction
            icon
            ctx={{ ...slot.ctx, facts }}
            viewing={viewings[0]}
            link={settings.calendarLink}
            asked={settings.calendarAsked}
            note={listing?.note}
            inCalendar={anyInCalendar}
            onAdded={(how) => on.calendar(how)}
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
            onClick={(e) => on.open('viewings', slot, e.currentTarget)}
          >
            {anyInCalendar ? <CalendarCheck /> : <CalendarPlus />}
          </button>
        )}
        <button type="button" class="bb-icon-btn bb-icon-btn--pen" aria-label={t('notInterested')} data-bb-tip-title={t('notInterested')} data-bb-tip={t('strikeHint')} onClick={() => on.strike(slot)}>
          <X />
        </button>
      </div>
      {notes.length > 0 && (
        <ul class="bb-card-fit" role="list">
          {notes.map((n) => (
            <FitLine key={n.kind} note={n} rent={slot.ctx.kind === 'rent'} />
          ))}
        </ul>
      )}
    </div>
  );
});

function FitLine({ note: n, rent }: { note: FitNote; rent: boolean }) {
  switch (n.kind) {
    case 'clash': {
      const address = n.with.facts.address || n.with.facts.title || n.with.id;
      return (
        <li class="bb-fit-miss" data-bb-tip={t('tipFitClash', { address })}>
          <CalendarX2 aria-hidden="true" />
          {t('fitClash', { address: address.replace(/, [^,]+$/, '') })}
        </li>
      );
    }
    case 'drop':
      return (
        <li
          class="bb-card-drop"
          data-bb-tip={
            rent
              ? pick([`Husleia har gått ned ${kr(n.by)} siden du lagret boligen`, `The rent has dropped ${kr(n.by)} since you saved this home`])
              : pick([`Prisen har gått ned ${kr(n.by)} siden du lagret boligen`, `The price has dropped ${kr(n.by)} since you saved this home`])
          }
        >
          <TrendingDown aria-hidden="true" />
          {pick([`${kr(n.by)} lavere enn da du lagret den`, `${kr(n.by)} lower than when you saved it`])}
        </li>
      );
    case 'seen':
      return (
        <li class="bb-card-seen">
          <Eye aria-hidden="true" />
          {pick([`Du så på den ${date(n.at)}`, `You looked at it ${date(n.at)}`])}
        </li>
      );
  }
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
                asked={settings.calendarAsked}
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Tell the browsing keys this Escape is taken: it closes only the sheet.
      e.preventDefault();
      closeToAnchor();
    };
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

/**
 * Finn's own lists, menus and sliders use Up and Down while they have focus:
 * leave those keys to them.
 */
function ownsArrows(e: KeyboardEvent): boolean {
  const el = e.composedPath()[0] as HTMLElement | undefined;
  if (el?.tagName === 'INPUT' && /^(radio|range)$/.test((el as HTMLInputElement).type)) return true;
  return !!el?.closest?.('[role=listbox],[role=menu],[role=menubar],[role=combobox],[role=tree],[role=grid],[role=slider],[role=spinbutton],[role=radiogroup],[role=tablist]');
}

/** Cards that next and previous step through: on the page, shown, and not ruled out. */
function browsable(slots: CardSlot[], book: Map<string, TrackedListing> | undefined): CardSlot[] {
  return slots.filter((s) => !book?.get(s.id)?.rejected && s.article.isConnected && s.article.offsetParent !== null);
}
