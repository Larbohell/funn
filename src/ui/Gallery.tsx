/**
 * The user's own look through a listing's photos: a calm grid with the
 * agent's captions, where photos can be pinned (kept, in the user's order),
 * hidden, searched by caption, and opened large. Floor plans have a tab of
 * their own. Images are loaded from Finn's CDN as Finn's own page does;
 * nothing is downloaded or kept apart from the addresses the user pins.
 *
 * Used by the listing panel (with the full gallery) and by Compare in the
 * book (floor plans only, view only).
 */
import { ChevronLeft, ChevronRight, Eye, EyeOff, ImageOff, LayoutGrid, Pin, PinOff, Search, X } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { matchesCaption, type Gallery } from '../lib/finn/media';
import { t } from '../lib/i18n';
import { finnImage } from '../lib/sanitize';
import type { Photo, PhotoPicks } from '../lib/types';
import { dismissTip } from './tips';

export type GalleryTab = 'photos' | 'plans';

export interface PhotoActions {
  pin: (p: Photo) => void;
  unpin: (uri: string) => void;
  move: (uri: string, by: -1 | 1) => void;
  hide: (uri: string) => void;
  unhide: (uri: string) => void;
  hideMany: (uris: string[]) => void;
  unhideMany: (uris: string[]) => void;
}

const NO_PICKS: PhotoPicks = { pinned: [], hidden: [] };

/** A Finn CDN image that shows its caption when the photo is gone. */
export function FinnPhoto(props: { photo: Photo; width: 240 | 480 | 960 | 1280 | 1600; class?: string; sizes?: string; eager?: boolean; alt?: string }) {
  const { photo, width } = props;
  const [broken, setBroken] = useState(false);
  const src = finnImage(photo.uri, width);
  if (!src || broken) {
    return (
      <span class={`bb-ph-gone ${props.class ?? ''}`}>
        <ImageOff aria-hidden="true" />
        <span>{t('photoGone')}</span>
      </span>
    );
  }
  const big = width >= 960 ? finnImage(photo.uri, 1600) : finnImage(photo.uri, 960);
  return (
    <img
      class={props.class}
      src={src}
      srcset={props.sizes ? `${src} ${width}w, ${big} ${width >= 960 ? 1600 : 960}w` : undefined}
      sizes={props.sizes}
      width={photo.w}
      height={photo.h}
      alt={props.alt ?? photo.caption ?? ''}
      loading={props.eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setBroken(true)}
    />
  );
}

export function GalleryDialog(props: {
  gallery: Gallery;
  picks?: PhotoPicks;
  title: string;
  tab?: GalleryTab;
  /** Open straight on this photo, large. */
  open?: string;
  /** Without actions the gallery is view only. */
  actions?: PhotoActions;
  onClose: () => void;
}) {
  const { gallery, actions } = props;
  const picks = props.picks ?? NO_PICKS;
  const [tab, setTab] = useState<GalleryTab>(props.tab ?? (gallery.photos.length || !gallery.floorPlans.length ? 'photos' : 'plans'));
  const [query, setQuery] = useState('');
  const [viewing, setViewingState] = useState<string | undefined>(props.open);
  // Opened straight on a photo (from a card or the listing's own photos),
  // Escape closes the whole dialog at once: the user never asked for the grid.
  // Once they have been to the grid, Escape from a photo goes back to it.
  const straight = useRef(!!props.open);
  const setViewing = (uri: string | undefined) => {
    if (!uri) straight.current = false;
    setViewingState(uri);
  };
  const [hiddenOpen, setHiddenOpen] = useState(false);
  // On the first render the dialog itself places focus (after noting who
  // opened it, to return focus there); a viewer opened later focuses itself.
  const firstMount = useRef(true);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  // Pinned photos the listing no longer has still belong to the user.
  const source = tab === 'photos' ? gallery.photos : gallery.floorPlans;
  const known = new Set(source.map((p) => p.uri));
  const pinnedHere = picks.pinned.filter((p) => known.has(p.uri) || (tab === 'photos' && !gallery.floorPlans.some((f) => f.uri === p.uri)));
  const pinnedKeys = new Set(pinnedHere.map((p) => p.uri));
  const hiddenKeys = new Set(picks.hidden);
  const rest = source.filter((p) => !pinnedKeys.has(p.uri) && !hiddenKeys.has(p.uri));
  const hidden = source.filter((p) => hiddenKeys.has(p.uri));
  const hasCaptions = source.some((p) => p.caption);
  const q = query.trim();
  const shown = (list: Photo[]) => (q ? list.filter((p) => matchesCaption(p, q)) : list);
  const pinnedShown = shown(pinnedHere);
  const restShown = shown(rest);
  const hiddenShown = shown(hidden);
  // The large view steps through what the grid shows, in the same order.
  const sequence = useMemo(() => [...pinnedShown, ...restShown], [pinnedShown.map((p) => p.uri).join(), restShown.map((p) => p.uri).join()]);

  useEffect(() => {
    // A note left showing behind the dialog would eat its first Escape.
    dismissTip();
    opener.current = (root.current?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement ?? null;
    // Opened straight on a photo: focus the photo, so the arrow keys step
    // through photos at once (and the close button isn't the first thing lit).
    root.current?.querySelector<HTMLElement>(props.open ? '.bb-g-stage' : '[data-autofocus]')?.focus({ preventScroll: true });
    firstMount.current = false;
    const html = document.documentElement;
    const before = html.style.overflow;
    // Lock the page's scrolling behind the dialog. On Finn's search page in
    // Firefox that drops the page back to the top (the body turns into its
    // own scroller), so there the lock is undone and the backdrop eats the
    // wheel instead (see onWheel below).
    const at = { x: scrollX, y: scrollY };
    html.style.overflow = 'hidden';
    if (scrollX !== at.x || scrollY !== at.y) {
      html.style.overflow = before;
      scrollTo(at.x, at.y);
    }
    return () => {
      html.style.overflow = before;
      (opener.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
  }, []);

  // Escape is heard on the window, in the capture phase: pinning or hiding a
  // photo moves its tile, the focused button goes away with it, and focus
  // falls back to Finn's page. A listener on the dialog would then never hear
  // the key (our shadow roots also stop key events from bubbling), the
  // gallery would stay open, and the next click anywhere would only close it.
  // The arrow keys step through photos the same way, wherever focus is
  // (the close button, or Finn's page after a tile went away), except while
  // typing in the caption search.
  const photosInView = sequence.length ? sequence : source;
  const step = (by: number) => {
    if (!viewing || !photosInView.length) return;
    let i = photosInView.findIndex((p) => p.uri === viewing);
    if (i < 0) i = 0;
    const next = photosInView[(i + by + photosInView.length) % photosInView.length];
    if (next) setViewing(next.uri);
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (viewing && !straight.current) setViewing(undefined);
      else props.onClose();
      return;
    }
    if (viewing && (e.key === 'g' || e.key === 'G') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const target = e.composedPath()[0] as HTMLElement | undefined;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      setViewing(undefined);
      return;
    }
    if (!viewing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    const target = e.composedPath()[0] as HTMLElement | undefined;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    e.preventDefault();
    e.stopPropagation();
    step(e.key === 'ArrowLeft' ? -1 : 1);
  };
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, []);
  // Keep focus inside the dialog when the focused tile moves away.
  useEffect(() => {
    const el = root.current;
    const active = (el?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement;
    if (el && (!active || !el.contains(active))) el.focus({ preventScroll: true });
  }, [picks]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') trapFocus(e, root.current);
  };

  const tabButton = (id: GalleryTab, label: string, n: number) => (
    <button
      type="button"
      role="tab"
      class="bb-g-tab"
      aria-selected={tab === id}
      disabled={n === 0}
      onClick={() => {
        setTab(id);
        setViewing(undefined);
      }}
    >
      {label} <span class="bb-num bb-muted">{n}</span>
    </button>
  );

  return (
    <div
      class="bb-g-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}
      // The page behind never scrolls while the dialog is open.
      onWheel={(e) => e.target === e.currentTarget && e.preventDefault()}
    >
      <div ref={root} class="bb-g" role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1} onKeyDown={onKey}>
        <header class="bb-g-head">
          <h2 class="bb-g-title bb-serif">{props.title}</h2>
          <div class="bb-g-tabs" role="tablist">
            {tabButton('photos', t('photosTab'), gallery.photos.length)}
            {tabButton('plans', t('floorPlansTab'), gallery.floorPlans.length)}
          </div>
          {hasCaptions && !viewing && (
            <label class="bb-g-search">
              <Search aria-hidden="true" />
              <input type="search" value={query} placeholder={t('searchCaptions')} aria-label={t('searchCaptionsLabel')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <button type="button" class="bb-icon-btn bb-g-close" data-autofocus aria-label={t('close')} onClick={props.onClose}>
            <X />
          </button>
        </header>

        {viewing ? (
          <Viewer
            photos={photosInView}
            uri={viewing}
            onStep={step}
            focusOnMount={!firstMount.current}
            plan={tab === 'plans'}
            pinned={pinnedKeys}
            actions={actions}
            onPick={setViewing}
            onBack={() => setViewing(undefined)}
          />
        ) : (
          <div class="bb-g-body">
            {q && (
              <p class="bb-g-found bb-small" aria-live="polite">
                {pinnedShown.length + restShown.length + hiddenShown.length
                  ? t('captionHits', { n: pinnedShown.length + restShown.length, total: pinnedHere.length + rest.length, q })
                  : t('captionNoHits', { q })}
              </p>
            )}
            {!hasCaptions && source.length > 0 && <p class="bb-g-found bb-small bb-muted">{t('noCaptions')}</p>}
            {pinnedShown.length > 0 && (
              <GridSection title={t('photosYouPinned')} n={pinnedShown.length}>
                {pinnedShown.map((p) => (
                  <Tile
                    key={p.uri}
                    photo={p}
                    plan={tab === 'plans'}
                    pinned
                    index={pinnedHere.indexOf(p)}
                    count={pinnedHere.length}
                    actions={actions}
                    onOpen={() => setViewing(p.uri)}
                  />
                ))}
              </GridSection>
            )}
            {restShown.length > 0 && (
              <GridSection
                title={pinnedShown.length ? t('otherPhotos') : undefined}
                n={restShown.length}
                action={
                  actions && restShown.length > 1 ? (
                    <button
                  type="button"
                  class="bb-btn bb-btn--quiet"
                  data-bb-g="hide-all"
                  onClick={() => {
                    actions.hideMany(restShown.map((p) => p.uri));
                    setHiddenOpen(true);
                  }}
                >
                  <EyeOff aria-hidden="true" />
                  {q ? (restShown.length === 2 ? t('hideAllHitsTwo') : t('hideAllHits', { n: restShown.length })) : pinnedShown.length ? t('hideAllOthers') : t('hideAllPhotos')}
                </button>
                  ) : undefined
                }
              >
                {restShown.map((p) => (
                  <Tile key={p.uri} photo={p} plan={tab === 'plans'} actions={actions} onOpen={() => setViewing(p.uri)} />
                ))}
              </GridSection>
            )}
            {!q && pinnedShown.length === 0 && restShown.length > 0 && actions && tab === 'photos' && <p class="bb-g-tip bb-small bb-muted">{t('pinTipGallery')}</p>}
            {!q && actions && pinnedShown.length === 0 && restShown.length === 0 && hiddenShown.length > 0 && <p class="bb-g-tip bb-small bb-muted">{t('allPhotosHidden')}</p>}
            {hiddenShown.length > 0 && (
              <details class="bb-g-hidden" open={hiddenOpen} onToggle={(e) => setHiddenOpen((e.currentTarget as HTMLDetailsElement).open)}>
                <summary>{t('photosYouHid', { n: hiddenShown.length })}</summary>
                {actions && hiddenShown.length > 1 && (
                  <div class="bb-g-tools">
                    <button type="button" class="bb-btn bb-btn--quiet" data-bb-g="unhide-all" onClick={() => actions.unhideMany(hiddenShown.map((p) => p.uri))}>
                      <Eye aria-hidden="true" />
                      {t('unhideAllPhotos')}
                    </button>
                  </div>
                )}
                <div class="bb-g-grid">
                  {hiddenShown.map((p) => (
                    <figure key={p.uri} class="bb-g-tile is-hidden">
                      <FinnPhoto photo={p} width={240} class="bb-g-img" />
                      {p.caption && <figcaption>{p.caption}</figcaption>}
                      {actions && (
                        <div class="bb-g-acts">
                          <button type="button" class="bb-btn bb-btn--quiet" onClick={() => actions.unhide(p.uri)}>
                            <Eye aria-hidden="true" />
                            {t('showAgain')}
                          </button>
                        </div>
                      )}
                    </figure>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function GridSection(props: { title?: string; n: number; action?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="bb-g-sec">
      {(props.title || props.action) && (
        <div class="bb-g-sec-head">
          {props.title && (
            <h3 class="bb-h">
              {props.title} <small class="bb-num">{props.n}</small>
            </h3>
          )}
          {props.action}
        </div>
      )}
      <div class="bb-g-grid">{props.children}</div>
    </section>
  );
}

function Tile(props: { photo: Photo; plan: boolean; pinned?: boolean; index?: number; count?: number; actions?: PhotoActions; onOpen: () => void }) {
  const { photo: p, actions } = props;
  return (
    <figure class={`bb-g-tile${props.pinned ? ' is-pinned' : ''}${props.plan ? ' is-plan' : ''}`}>
      <button type="button" class="bb-g-open" onClick={props.onOpen} aria-label={t('openPhoto', { caption: p.caption ?? '' }).trim()}>
        <FinnPhoto photo={p} width={480} class="bb-g-img" />
      </button>
      {p.caption && <figcaption data-bb-tip={p.caption} data-bb-tip-if-cut>{p.caption}</figcaption>}
      {actions && <TileActions photo={p} pinned={!!props.pinned} index={props.index} count={props.count} actions={actions} />}
    </figure>
  );
}

function TileActions(props: { photo: Photo; pinned: boolean; index?: number; count?: number; actions: PhotoActions }) {
  const { photo: p, actions, pinned } = props;
  return (
    <div class="bb-g-acts">
      <button
        type="button"
        class="bb-icon-btn"
        aria-pressed={pinned}
        data-bb-tip-title={pinned ? undefined : t('pinPhoto')}
        data-bb-tip={pinned ? t('unpinPhoto') : t('tipPin')}
        aria-label={pinned ? t('unpinPhoto') : t('pinPhoto')}
        onClick={() => (pinned ? actions.unpin(p.uri) : actions.pin(p))}
      >
        {pinned ? <PinOff /> : <Pin />}
      </button>
      {pinned && props.index != null && props.count != null && props.count > 1 && (
        <>
          <button type="button" class="bb-icon-btn" disabled={props.index === 0} data-bb-tip={t('moveEarlier')} aria-label={t('moveEarlier')} onClick={() => actions.move(p.uri, -1)}>
            <ChevronLeft />
          </button>
          <button type="button" class="bb-icon-btn" disabled={props.index === props.count - 1} data-bb-tip={t('moveLater')} aria-label={t('moveLater')} onClick={() => actions.move(p.uri, 1)}>
            <ChevronRight />
          </button>
        </>
      )}
      <button type="button" class="bb-icon-btn bb-g-hide" data-bb-tip-title={t('hidePhoto')} data-bb-tip={t('tipHidePhoto')} aria-label={t('hidePhoto')} onClick={() => actions.hide(p.uri)}>
        <EyeOff />
      </button>
    </div>
  );
}

const BIG = 1280;
const BIG_SIZES = '(max-width: 900px) 100vw, 1280px';
/** How long to keep showing the last photo while the next one loads. */
const SWAP_WAIT_MS = 900;
const warmed = new Map<string, Promise<void>>();

/**
 * Loads and decodes a photo at the viewer's size, so stepping to it shows it
 * at once. Only used for the photo being stepped to and its near neighbours
 * while the viewer is open; nothing is fetched ahead otherwise.
 */
function warm(photo: Photo): Promise<void> {
  const known = warmed.get(photo.uri);
  if (known) return known;
  const src = finnImage(photo.uri, BIG);
  const big = finnImage(photo.uri, 1600);
  if (!src) return Promise.resolve();
  const img = new Image();
  img.decoding = 'async';
  if (big) {
    img.sizes = BIG_SIZES;
    img.srcset = `${src} ${BIG}w, ${big} 1600w`;
  }
  img.src = src;
  const done = img.decode().catch(() => {
    // A broken photo shows its caption instead; let it through.
    warmed.delete(photo.uri);
  });
  warmed.set(photo.uri, done);
  return done;
}

/**
 * The photo on stage: the last one stays up until the next has loaded, then
 * the two cross over, so stepping never shows an empty frame.
 */
function useStagePhoto(photo: Photo | undefined) {
  const [shown, setShown] = useState(photo);
  const [leaving, setLeaving] = useState<Photo>();
  useEffect(() => {
    if (!photo || photo.uri === shown?.uri) {
      if (photo && photo !== shown) setShown(photo);
      return;
    }
    let done = false;
    const swap = () => {
      if (done) return;
      done = true;
      setLeaving(shown);
      setShown(photo);
    };
    const timer = setTimeout(swap, SWAP_WAIT_MS);
    void warm(photo).then(swap);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [photo?.uri, photo]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(undefined), 260);
    return () => clearTimeout(timer);
  }, [leaving]);
  return { shown: shown ?? photo, leaving: leaving && leaving.uri !== shown?.uri ? leaving : undefined };
}

function Viewer(props: {
  photos: Photo[];
  uri: string;
  plan: boolean;
  pinned: Set<string>;
  actions?: PhotoActions;
  onPick: (uri: string) => void;
  onStep: (by: number) => void;
  focusOnMount?: boolean;
  onBack?: () => void;
}) {
  const { photos } = props;
  let i = photos.findIndex((p) => p.uri === props.uri);
  if (i < 0) i = 0;
  const photo = photos[i];
  const go = props.onStep;
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.focusOnMount) stage.current?.focus();
  }, []);
  const { shown, leaving } = useStagePhoto(photo);
  // Get the next two and the one before ready, so stepping either way is instant.
  useEffect(() => {
    if (photos.length < 2) return;
    for (const by of [1, -1, 2]) {
      const p = photos[(i + by + photos.length) % photos.length];
      if (p && p.uri !== photo?.uri) void warm(p);
    }
  }, [photo?.uri, photos.length]);
  if (!photo || !shown) return null;
  const pinned = props.pinned.has(photo.uri);
  return (
    <div class={`bb-g-viewer${props.plan ? ' is-plan' : ''}`}>
      <div class="bb-g-stage" ref={stage} tabIndex={-1} aria-roledescription={t('photoViewer')}>
        {photos.length > 1 && (
          <button type="button" class="bb-g-step bb-g-prev" aria-label={t('previousPhoto')} onClick={() => go(-1)}>
            <ChevronLeft />
          </button>
        )}
        {leaving && <FinnPhoto key={`out-${leaving.uri}`} photo={leaving} width={BIG} sizes={BIG_SIZES} class="bb-g-big is-leaving" alt="" eager />}
        <FinnPhoto key={shown.uri} photo={shown} width={BIG} sizes={BIG_SIZES} class={`bb-g-big${leaving ? ' is-entering' : ''}`} eager />
        {photos.length > 1 && (
          <button type="button" class="bb-g-step bb-g-next" aria-label={t('nextPhoto')} onClick={() => go(1)}>
            <ChevronRight />
          </button>
        )}
      </div>
      <div class="bb-g-viewer-foot">
        {props.onBack && (
          <button type="button" class="bb-btn bb-btn--quiet bb-g-all" data-bb-tip={t('tipAllPhotos')} onClick={props.onBack}>
            <LayoutGrid aria-hidden="true" />
            {t('allPhotos')}
          </button>
        )}
        <p class="bb-g-caption">
          <span data-bb-tip={photo.caption || undefined} data-bb-tip-if-cut>
            {photo.caption ?? ''}
          </span>
        </p>
        <span class="bb-num bb-muted bb-small">
          {i + 1} / {photos.length}
        </span>
        {props.actions && (
          <span class="bb-g-row">
            <button type="button" class="bb-btn bb-btn--quiet" aria-pressed={pinned} data-bb-tip={pinned ? undefined : t('tipPin')} onClick={() => (pinned ? props.actions!.unpin(photo.uri) : props.actions!.pin(photo))}>
              {pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
              {pinned ? t('unpinPhoto') : t('pinPhoto')}
            </button>
            <button
              type="button"
              class="bb-btn bb-btn--quiet"
              data-bb-tip={t('tipHidePhoto')}
              onClick={() => {
                const next = photos[i + 1] ?? photos[i - 1];
                props.actions!.hide(photo.uri);
                if (next && next.uri !== photo.uri) props.onPick(next.uri);
                else props.onBack?.();
              }}
            >
              <EyeOff aria-hidden="true" />
              {t('hidePhoto')}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/** Keeps Tab inside the dialog. */
function trapFocus(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), input, summary, [tabindex="0"]')).filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const active = (root.getRootNode() as Document | ShadowRoot).activeElement;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
