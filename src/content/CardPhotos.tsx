/**
 * Previous and next arrows inside the photo of a search result card, so you
 * can look through a home's photos without leaving the list.
 *
 * Legal and courtesy line (see project notes): nothing is read until the user
 * presses an arrow on a card. That first press reads that one listing page
 * (the same request as opening it, shared with the quick look, see pages.ts).
 * From then on the user is browsing that home's photos, so the next one or
 * two photos in the direction they are going are fetched ahead from Finn's
 * image server. Other cards are never read or fetched ahead.
 *
 * The photo the card shows changes only once the next one has been decoded,
 * so it never flashes blank. Our photo floats over Finn's own inside the same
 * box (nothing of Finn's is moved or changed), and lets clicks through to
 * Finn's link, so a click on the photo still opens the listing.
 */
import { ChevronLeft, ChevronRight, ChevronsFromAxisVertical, ChevronsToAxisVertical, Images, LoaderCircle } from 'lucide-preact';
import { memo } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fetchListingPage } from '../lib/finn/fetch';
import { cardSequence, photoKey, stepIndex } from '../lib/finn/media';
import { t } from '../lib/i18n';
import { safeImageUrl } from '../lib/sanitize';
import { cleanIds, isTwinCard, PHOTO_BOX, setWide, WIDE_KEY, WIDE_SIZES, wideIds } from '../lib/wide';
import { browser } from 'wxt/browser';
import type { PhotoPicks } from '../lib/types';
import type { CardSlot } from './Cards';
import { enqueue, pages, remember } from './pages';

/** Steps asked for before a card's photos were mounted (keyboard, see Cards.tsx). */
const steppers = new Map<string, (by: 1 | -1) => void>();
const waiting = new Map<string, 1 | -1>();

/** Steps the photo of a card whose arrows are mounted, or will be shortly. */
export function stepCardPhoto(id: string, by: 1 | -1) {
  const step = steppers.get(id);
  if (step) step(by);
  else waiting.set(id, by);
}

/**
 * Where the pointer was when a card's arrows were set up. The arrows are made
 * on the pointer's way in, so without this a pointer that then rests on the
 * photo would show no arrows until it moved again.
 */
let lastPointer: { x: number; y: number; type: string } | undefined;
export function notePointer(e: PointerEvent) {
  lastPointer = { x: e.clientX, y: e.clientY, type: e.pointerType };
}

/** The widths Finn's CDN serves that a search card can use. */
const WIDTHS = [240, 320, 480, 640, 960];
/** Finn's own sizes for its card photo, used when the card doesn't say. */
const SIZES = '(min-width: 1300px) 625px, (min-width: 1025px) 645px, (min-width: 768px) 33vw, 100vw';
/** How many photos ahead to fetch once the user is browsing a home. */
const AHEAD = 2;
/** Show the arrow as busy only when getting the photos takes a while. */
const SLOW_MS = 600;
/** How long a short message ("only one photo") stays. */
const NOTE_MS = 2400;

export function srcsetFor(uri: string): string | undefined {
  const safe = safeImageUrl(uri);
  if (!safe || !/\/dynamic\/[a-z0-9]+\//i.test(safe)) return undefined;
  return WIDTHS.map((w) => `${safe.replace(/\/dynamic\/[a-z0-9]+\//i, `/dynamic/${w}w/`)} ${w}w`).join(', ');
}

/**
 * Decoded photos, kept so a photo seen a moment ago shows again at once.
 * A small number: they are a few hundred kB of pixels each.
 */
const decoded = new Map<string, Promise<boolean>>();
const held: HTMLImageElement[] = [];
const MAX_HELD = 12;
function decode(uri: string, sizes: string): Promise<boolean> {
  const key = `${uri} ${sizes}`;
  const known = decoded.get(key);
  if (known) return known;
  const srcset = srcsetFor(uri);
  if (!srcset) return Promise.resolve(false);
  const img = new Image();
  img.decoding = 'async';
  img.sizes = sizes;
  img.srcset = srcset;
  held.push(img);
  if (held.length > MAX_HELD) {
    const old = held.shift()!;
    decoded.delete(`${old.dataset.uri} ${old.sizes}`);
  }
  img.dataset.uri = uri;
  const done = img.decode().then(
    () => true,
    () => {
      decoded.delete(key);
      return false;
    },
  );
  decoded.set(key, done);
  return done;
}

/** The box Finn draws a card's photo in, if the card has one we can work with. */
export function photoBox(article: HTMLElement): HTMLElement | undefined {
  const imgs = Array.from(article.querySelectorAll<HTMLImageElement>('img')).filter((i) => !/logo/i.test(i.alt));
  const img = imgs[0];
  const box = img?.parentElement;
  if (!img || !box || box === article) return undefined;
  // Cards with several photos side by side (some new-build projects) are left alone.
  if (imgs.filter((i) => box.contains(i)).length > 1) return undefined;
  return box;
}

/** Finn's own photo on a card, as the photo key the viewer knows. */
export function coverOf(article: HTMLElement): string | undefined {
  const img = photoBox(article)?.querySelector('img');
  const src = (img?.currentSrc || img?.src || '').split('?')[0];
  return src && safeImageUrl(src) ? photoKey(src) : undefined;
}

/** The photo each card with arrows shows now (undefined = Finn's own). */
const shownNow = new Map<string, () => string | undefined>();

/**
 * A plain click on a card's photo opens the viewer at the photo shown,
 * instead of the listing. Listened for on the whole page (capture), not per
 * card, so the very first click or tap works even before the pointer has
 * set up that card's arrows. Cmd/Ctrl/Shift/Alt-click and the middle button
 * still open the listing the way Finn's link does, and the text under the
 * photo still opens it as before. Returns true when it took the click.
 */
export function photoClick(e: MouseEvent, slot: CardSlot, open: (slot: CardSlot, uri: string | undefined) => void): boolean {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.defaultPrevented) return false;
  const target = e.target as Element | null;
  // Our own arrows and buttons, and Finn's buttons over the photo (the heart), keep their clicks.
  if (!target?.closest || target.closest('[data-boligbok]')) return false;
  const control = target.closest('button, w-button, [role="button"], input, label');
  if (control && slot.article.contains(control)) return false;
  const box = photoBox(slot.article);
  if (!box) return false;
  const r = box.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
  e.preventDefault();
  e.stopImmediatePropagation();
  open(slot, shownNow.get(slot.id)?.() ?? coverOf(slot.article));
  return true;
}

/**
 * Reads a card's listing page (for its photos), once, after any read queued
 * before it. Remembered inside the queued job, so a quick look or viewer
 * queued right behind this read finds the page instead of reading it again.
 * A miss is not remembered, so the next press tries again.
 */
export async function readCardPage(slot: CardSlot) {
  return (
    pages.get(slot.id) ??
    (await enqueue(async () => {
      const known = pages.get(slot.id);
      if (known) return known;
      const got = await fetchListingPage(slot.ctx.url, slot.id, slot.ctx.kind);
      if (got) remember(slot.id, got);
      return got;
    }))
  );
}

/**
 * The homes whose two-photo card the user widened (src/lib/wide.ts), shared
 * by every card on the page and kept up to date from storage. The layout
 * itself is the page-start script's job (entrypoints/wide.content.ts).
 */
let wide: Set<string> | undefined;
const wideListeners = new Set<() => void>();
function watchWide() {
  if (wide) return;
  wide = new Set();
  wideIds().then((ids) => {
    wide = new Set(ids);
    wideListeners.forEach((f) => f());
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(WIDE_KEY in changes)) return;
    wide = new Set(cleanIds(changes[WIDE_KEY].newValue));
    wideListeners.forEach((f) => f());
  });
}
function useWide(id: string): [boolean, (on: boolean) => void] {
  watchWide();
  const [on, setOn] = useState(() => wide!.has(id));
  useEffect(() => {
    const f = () => setOn(wide!.has(id));
    wideListeners.add(f);
    f();
    return () => void wideListeners.delete(f);
  }, [id]);
  return [
    on,
    (next) => {
      // Shown at once; storage tells the page-start script to change the layout.
      wide = new Set(wide);
      if (next) wide.add(id);
      else wide.delete(id);
      setOn(next);
      setWide(id, next);
    },
  ];
}

type Note = 'one' | 'failed';

export const CardPhotos = memo(function CardPhotos(props: {
  slot: CardSlot;
  picks: PhotoPicks | undefined;
  keys: boolean;
  /** Opens the photo viewer on this photo; undefined when the user keeps Finn's own click (setting photoViewer). */
  onOpen?: (slot: CardSlot, uri: string | undefined) => void;
}) {
  const { slot } = props;
  const [list, setList] = useState<string[]>();
  /** Index in `list` of the photo shown; -1 = Finn's own photo, not in the list. */
  const [at, setAt] = useState(-1);
  /** The photo we draw over Finn's; undefined = Finn's own shows. */
  const [shown, setShown] = useState<string>();
  const [over, setOver] = useState(false);
  /** Over any of the card's photos (a two-photo card's toggle shows over either). */
  const [overAny, setOverAny] = useState(false);
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState<1 | -1>();
  const [note, setNote] = useState<Note>();
  const [live, setLive] = useState('');
  const state = useRef({ list, target: -1, loading: false, want: 0, cover: '' as string | undefined, others: new Set<string>(), sizes: SIZES, ownSizes: SIZES, run: 0 });
  state.current.list = list;
  // Finn's two-photo cards can be shown as a regular card (src/lib/wide.ts).
  const [twin] = useState(() => isTwinCard(slot.article));
  const [widened, setWidened] = useWide(slot.id);
  const isWide = twin && widened;
  state.current.sizes = isWide ? WIDE_SIZES : state.current.ownSizes;
  const picksRef = useRef(props.picks);
  picksRef.current = props.picks;

  // Finn's own photo and how big it is drawn, read when the card is set up.
  useEffect(() => {
    const img = photoBox(slot.article)?.querySelector('img');
    state.current.cover = coverOf(slot.article);
    // Finn's own, kept aside while the card is widened (entrypoints/wide.content.ts).
    const sizes = img?.getAttribute('data-boligbok-sizes') || img?.getAttribute('sizes');
    if (sizes && sizes.length < 300) state.current.ownSizes = sizes;
    state.current.sizes = isWide ? WIDE_SIZES : state.current.ownSizes;
  }, [slot.article]);

  useEffect(() => {
    // Some cards show a second photo beside the first. Stepping passes over
    // it, or the card would show the same photo twice side by side; not once
    // the card is widened and shows one photo.
    const box = photoBox(slot.article);
    state.current.others = new Set(
      Array.from(isWide ? [] : slot.article.querySelectorAll<HTMLImageElement>('img'))
        .filter((i) => !/logo/i.test(i.alt) && !box?.contains(i))
        .map((i) => (i.currentSrc || i.src || '').split('?')[0])
        .filter((u) => !!safeImageUrl(u))
        .map(photoKey),
    );
  }, [slot.article, isWide]);

  // Arrows show while the pointer is over the photo, an arrow has focus, or
  // the keys are on this card. Finn's link lies over the photo, so we watch
  // the card and check where the pointer is.
  useEffect(() => {
    const box = photoBox(slot.article);
    if (!box) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const r = box.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      setOver((v) => (v === inside ? v : inside));
      const any = inside || [...slot.article.querySelectorAll(PHOTO_BOX)].some((b) => {
        const q = b.getBoundingClientRect();
        return q.width > 0 && e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom;
      });
      setOverAny((v) => (v === any ? v : any));
    };
    const onLeave = () => (setOver(false), setOverAny(false));
    if (lastPointer && lastPointer.type !== 'touch') onMove({ clientX: lastPointer.x, clientY: lastPointer.y, pointerType: lastPointer.type } as PointerEvent);
    slot.article.addEventListener('pointermove', onMove, { passive: true });
    slot.article.addEventListener('pointerover', onMove, { passive: true });
    slot.article.addEventListener('pointerleave', onLeave);
    return () => {
      slot.article.removeEventListener('pointermove', onMove);
      slot.article.removeEventListener('pointerover', onMove);
      slot.article.removeEventListener('pointerleave', onLeave);
    };
  }, [slot.article]);

  // The photo the viewer should open on, for the page-wide click handler
  // (photoClick below), which works on cards whose arrows aren't set up yet.
  const shownRef = useRef(shown);
  shownRef.current = shown;
  useEffect(() => {
    const get = () => shownRef.current ?? state.current.cover;
    shownNow.set(slot.id, get);
    return () => {
      if (shownNow.get(slot.id) === get) shownNow.delete(slot.id);
    };
  }, [slot.id]);
  // The pointer shows a magnifier over the photo (page style in main.tsx).
  const zoom = over && !!props.onOpen;
  useEffect(() => {
    if (!zoom) return;
    slot.article.setAttribute('data-bb-photo-zoom', '');
    return () => slot.article.removeAttribute('data-bb-photo-zoom');
  }, [zoom, slot.article]);

  const show = async (target: number, by: 1 | -1, tries = 0): Promise<void> => {
    const s = state.current;
    const l = s.list;
    if (!l?.length) return;
    // Pass over a photo the card already shows beside this one.
    if (s.others.has(l[target]) && l.length > s.others.size + 1 && tries < l.length) return show(stepIndex(target, by, l.length), by, tries + 1);
    s.target = target;
    const run = ++s.run;
    const uri = l[target];
    if (uri === s.cover) {
      setAt(target);
      setShown(undefined);
    } else {
      const ok = await decode(uri, s.sizes);
      if (run !== s.run) return;
      // A photo that won't load is passed over, the way it came.
      if (!ok) return tries < 3 && l.length > 1 ? show(stepIndex(target, by, l.length), by, tries + 1) : undefined;
      setAt(target);
      setShown(uri);
    }
    setLive(t('cardPhotoCount', { n: target + 1, total: l.length }));
    // Browsing: have the next photos ready the way the user is going.
    for (let i = 1; i <= AHEAD; i++) {
      const next = l[stepIndex(target, by * i, l.length)];
      if (next && next !== s.cover) decode(next, s.sizes);
    }
  };

  const flash = (n: Note) => {
    setNote(n);
    setLive(n === 'one' ? t('cardPhotoOnlyOne') : t('cardPhotoFailed'));
    setTimeout(() => setNote((x) => (x === n ? undefined : x)), NOTE_MS);
  };

  const load = async (by: 1 | -1) => {
    const s = state.current;
    s.loading = true;
    const slow = setTimeout(() => setBusy(by), SLOW_MS);
    const page = await readCardPage(slot);
    clearTimeout(slow);
    setBusy(undefined);
    s.loading = false;
    if (!page) {
      s.want = 0;
      return flash('failed');
    }
    const seq = cardSequence(page.gallery, picksRef.current, s.cover);
    s.list = seq.list;
    setList(seq.list);
    const want = s.want;
    s.want = 0;
    s.target = seq.start;
    if (seq.list.length < 2 && (seq.start >= 0 || !seq.list.length)) return flash('one');
    if (want) show(stepIndex(seq.start, want, seq.list.length), want > 0 ? 1 : -1);
  };

  const step = (by: 1 | -1) => {
    const s = state.current;
    if (!s.list) {
      s.want += by;
      if (!s.loading) load(by);
      return;
    }
    if (s.list.length < 2 && s.target >= 0) return flash('one');
    show(stepIndex(s.target, by, s.list.length), by);
  };

  useEffect(() => {
    steppers.set(slot.id, step);
    const queued = waiting.get(slot.id);
    if (queued) {
      waiting.delete(slot.id);
      step(queued);
    }
    return () => {
      if (steppers.get(slot.id) === step) steppers.delete(slot.id);
    };
  });

  // The user's hidden and pinned photos may change while browsing.
  const picksKey = props.picks ? JSON.stringify([props.picks.pinned.map((p) => p.uri), props.picks.hidden]) : '';
  useEffect(() => {
    const page = pages.get(slot.id);
    if (!list || !page) return;
    const seq = cardSequence(page.gallery, props.picks, state.current.cover);
    const cur = shown ?? state.current.cover;
    const i = cur ? seq.list.indexOf(cur) : -1;
    state.current.list = seq.list;
    state.current.target = i;
    setList(seq.list);
    setAt(i);
    if (shown && i < 0) setShown(undefined);
  }, [picksKey]);

  const many = !list || list.length > 1 || (list.length === 1 && at < 0);
  const visible = (over || focused || props.keys) && many;
  const press = (by: 1 | -1) => (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    step(by);
  };
  const focusEvents = { onFocus: () => setFocused(true), onBlur: () => setFocused(false) };
  // The arrow keys step too while an arrow has focus.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    step(e.key === 'ArrowLeft' ? -1 : 1);
  };
  const place = slot.ctx.facts.address || slot.ctx.facts.title || '';
  const label = (key: 'cardPhotoPrev' | 'cardPhotoNext') => (place ? `${t(key)}: ${place}` : t(key));
  const srcset = shown ? srcsetFor(shown) : undefined;
  return (
    <div class={`bb-cp${visible ? ' bb-cp--on' : ''}`} onKeyDown={onKey}>
      {srcset && <img class="bb-cp-img" srcset={srcset} sizes={state.current.sizes} decoding="sync" alt="" />}
      {many && (
        <>
          <button type="button" class="bb-cp-btn bb-cp-prev" aria-label={label('cardPhotoPrev')} aria-busy={busy === -1 ? 'true' : undefined} onClick={press(-1)} {...focusEvents}>
            {busy === -1 ? <LoaderCircle class="bb-cp-spin" aria-hidden="true" /> : <ChevronLeft aria-hidden="true" />}
          </button>
          <button type="button" class="bb-cp-btn bb-cp-next" aria-label={label('cardPhotoNext')} aria-busy={busy === 1 ? 'true' : undefined} onClick={press(1)} {...focusEvents}>
            {busy === 1 ? <LoaderCircle class="bb-cp-spin" aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          </button>
        </>
      )}
      {note ? (
        <span class="bb-cp-count bb-cp-count--on" aria-hidden="true">
          {note === 'one' ? t('cardPhotoOnlyOne') : t('cardPhotoFailed')}
        </span>
      ) : props.onOpen ? (
        // Also the keyboard's way into the viewer.
        <button
          type="button"
          class={`bb-cp-count bb-cp-all${over || focused || props.keys ? ' bb-cp-count--on' : ''}`}
          aria-label={list && list.length > 1 ? t('seeAllPhotos', { n: list.length }) : t('seeThePhotos')}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            props.onOpen?.(slot, shown ?? state.current.cover);
          }}
          {...focusEvents}
        >
          <Images aria-hidden="true" />
          {list && list.length > 1 && at >= 0 && <span aria-hidden="true">{t('cardPhotoCount', { n: at + 1, total: list.length })}</span>}
        </button>
      ) : (
        list && list.length > 1 && at >= 0 && (
          <span class={`bb-cp-count${visible ? ' bb-cp-count--on' : ''}`} aria-hidden="true">
            {t('cardPhotoCount', { n: at + 1, total: list.length })}
          </span>
        )
      )}
      {twin && (
        <button
          type="button"
          class={`bb-cp-btn bb-cp-wide${overAny || focused || props.keys ? ' bb-cp-wide--on' : ''}`}
          aria-pressed={isWide}
          aria-label={isWide ? t('cardShowTwo') : t('cardShowWide')}
          data-bb-tip={isWide ? t('cardShowTwo') : t('cardShowWide')}
          data-bb-wide-btn=""
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setWidened(!isWide);
          }}
          {...focusEvents}
        >
          {isWide ? <ChevronsToAxisVertical aria-hidden="true" /> : <ChevronsFromAxisVertical aria-hidden="true" />}
        </button>
      )}
      <span class="bb-cp-live" role="status">
        {live}
      </span>
    </div>
  );
});
