import { render } from 'preact';
import { browser } from 'wxt/browser';
import { useEffect, useState } from 'preact/hooks';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { BRAND } from '../brand';
import { CARD_SELECTOR, cardId, cardUrl, factsFromCard, factsFromSearchJson } from '../lib/finn/parse-card';
import { fetchListingPage } from '../lib/finn/fetch';
import type { Gallery } from '../lib/finn/media';
import { factsFromDom, hasEmbeddedData, parseCurrentPage, type ListingPage } from '../lib/finn/parse-listing';
import { classifyUrl, kindFromUrl, listingUrl, type FinnPage } from '../lib/finn/url';
import { getSettings, markOpened, recordFacts, subscribe, type ListingContext } from '../lib/store';
import type { ListingFacts, ListingKind, Settings } from '../lib/types';
import { useSettings } from '../ui/state';
import { Cards, type CardSlot } from './Cards';
import { Panel } from './Panel';
import uiCss from '../styles/ui.css?inline';
import contentCss from '../styles/content.css?inline';
import galleryCss from '../styles/gallery.css?inline';
import tipsCss from '../styles/tips.css?inline';
import cardPhotosCss from '../styles/cardPhotos.css?inline';
import { photoBox } from './CardPhotos';
import { installTips } from '../ui/tips';
import { fromPage, fromShadow } from './keys';

const CSS = uiCss + '\n' + contentCss + '\n' + galleryCss + '\n' + tipsCss;
// A search page has a host per result card. Card bars never show the photo
// viewer and draw their hover notes in the tip layer, so they get the
// smaller sheet: less CSS per root for the browser to match on every card.
const CARD_CSS = uiCss + '\n' + contentCss;
const SHEETS: Record<string, string> = { card: CARD_CSS, photo: cardPhotosCss };
const ATTR = `data-${BRAND.slug}`;

/**
 * Our UI lives in closed shadow roots, so Finn's own scripts (analytics,
 * session recorders) can't read the user's notes, tags or costs out of the
 * page. That changes behaviour, not just visibility: a listener on window
 * or document sees `composedPath()` and `event.target` stop at our host. So
 * Chromium e2e runs on the production build (see e2e/closed.mjs); only the
 * Firefox WebDriver check builds with `--mode e2e` for open roots.
 */
const SHADOW_MODE: ShadowRootMode = import.meta.env.MODE === 'e2e' ? 'open' : 'closed';
const mounts = new WeakMap<HTMLElement, HTMLElement>();
/** Every mount, so a change of theme repaints them all at once. */
const allMounts = new Set<HTMLElement>();
/** The user's theme. 'system' follows Finn's page (see pageIsDark). */
let theme: Settings['theme'] = 'system';
/**
 * Card bars sit inside Finn's own cards, with no paper of their own, so they
 * always follow the page: a dark theme would put pale ink on Finn's white
 * card. Everything with its own paper (panel, quick look, key card,
 * popovers) follows the user's theme.
 */
const wantDark = (kind?: string) => (kind === 'card' ? pageIsDark() : theme === 'dark' || (theme === 'system' && pageIsDark()));
function applyTheme(next: Settings['theme']) {
  theme = next;
  for (const m of allMounts) {
    if (!m.isConnected) allMounts.delete(m);
    else m.classList.toggle('bb-dark', wantDark(m.dataset.kind));
  }
}

/** Finn is light today; if it ever goes dark, our UI follows the page rather
 *  than the system so it never sits as pale ink on a white card. */
// Read once per burst of new hosts: getComputedStyle forces a style recalc,
// and a search page mounts a host per card while Finn is still changing the DOM.
let dark: { at: number; value: boolean } | undefined;
function pageIsDark(): boolean {
  const now = performance.now();
  if (dark && now - dark.at < 2000) return dark.value;
  dark = { at: now, value: readPageIsDark() };
  return dark.value;
}

function readPageIsDark(): boolean {
  for (const el of [document.body, document.documentElement]) {
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (!m || (m.length > 3 && Number(m[3]) === 0)) continue;
    const [r, g, b] = m.slice(0, 3).map((v) => Number(v) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
  }
  return false;
}

/** A host element with its own shadow root and our stylesheet inside. */
function shadowHost(kind: string, style?: Partial<CSSStyleDeclaration>): { host: HTMLElement; mount: HTMLElement } {
  const host = document.createElement('div');
  host.setAttribute(ATTR, kind);
  if (style) Object.assign(host.style, style);
  const root = host.attachShadow({ mode: SHADOW_MODE });
  const css = document.createElement('style');
  css.textContent = SHEETS[kind] ?? CSS;
  const mount = document.createElement('div');
  mount.dataset.kind = kind;
  mount.className = wantDark(kind) ? 'bb-root bb-dark' : 'bb-root';
  allMounts.add(mount);
  root.append(css, mount);
  // Keep Finn's keyboard shortcuts and click handlers out of our UI.
  for (const type of ['keydown', 'keyup', 'keypress'])
    root.addEventListener(type, (e) => {
      e.stopPropagation();
      // Shortcuts still work after a click on one of our buttons (keys.ts).
      if (kind === 'card' || kind === 'overlay' || kind === 'photo') fromShadow(e as KeyboardEvent);
    });
  if (kind !== 'tips' && kind !== 'photo') installTips(root, tipLayer);
  mounts.set(host, mount);
  return { host, mount };
}

/** Where hover notes are drawn: one host above everything, so a note is never
 *  clipped by a card or stacked under the next one. */
let tipHost: HTMLElement | undefined;
function tipLayer(): HTMLElement {
  if (tipHost?.isConnected) return mounts.get(tipHost)!;
  const made = shadowHost('tips', { position: 'fixed', top: '0', left: '0', width: '0', height: '0', zIndex: '2147483647' });
  tipHost = made.host;
  document.documentElement.append(made.host);
  return made.mount;
}

/** Page-level rules for folding struck-out cards. Only touches marked cards. */
function pageStyle(): HTMLStyleElement {
  const el = document.createElement('style');
  el.setAttribute(ATTR, 'page');
  el.textContent = `
    article[data-bb-struck="collapse"] > :not([${ATTR}]) { display: none !important; }
    article[data-bb-struck="collapse"] { min-height: 0 !important; box-shadow: none !important; background: transparent !important; }
    article[data-bb-photo-zoom] > a.sf-search-ad-link { cursor: zoom-in !important; }
    article[data-bb-peek], article[data-bb-kbd] { outline: 2.5px solid #1f2a2e !important; outline-offset: 3px; }
    [${ATTR}="card"] { position: relative; z-index: 11; grid-column: 1 / -1; }
    /* Make room for the docked panel on screens wide enough to share, with
       its empty paper drawn at once (see entrypoints/room.content/room.css,
       which does the same from the first paint of a full page load). */
    @media (min-width: 1100px) {
      html[data-bb-panel="open"] { padding-right: 360px !important; }
      html[data-bb-panel="open"] > body { max-width: calc(100vw - 360px) !important; }
      html[data-bb-panel="open"]::after {
        content: ''; position: fixed; top: 50px; right: 0; bottom: 0; width: 360px;
        background: #fbf8f2; border-left: 1px solid #cbc1ad; box-shadow: -10px 0 30px rgba(40, 32, 20, 0.06); pointer-events: none;
      }
      html[data-bb-panel-live]::after { content: none; }
    }
  `;
  return el;
}

/* ---------------- Listing pages ---------------- */

const NO_GALLERY: Gallery = { photos: [], floorPlans: [] };

async function listingPage(id: string, kind: ListingKind): Promise<ListingPage> {
  const inline = Array.from(document.scripts)
    .filter((s) => !s.src && (s.textContent ?? '').includes('streamController.enqueue'))
    .map((s) => s.textContent)
    .join('\n');
  if (hasEmbeddedData(inline, id)) return parseCurrentPage(kind, id);
  // We got here by in-app navigation; the embedded data describes another
  // page. Fetch this listing's own page (same origin, nothing leaves Finn).
  const fetched = await fetchListingPage(location.href, id, kind);
  if (fetched) return { facts: { ...factsFromDom(document), ...fetched.facts }, gallery: fetched.gallery };
  return { facts: factsFromDom(document), gallery: NO_GALLERY };
}

function ListingApp({ page }: { page: Extract<FinnPage, { type: 'listing' }> }) {
  const settings = useSettings();
  const [ctx, setCtx] = useState<ListingContext>();
  const [gallery, setGallery] = useState<Gallery>(NO_GALLERY);
  useEffect(() => {
    let alive = true;
    listingPage(page.id, page.kind).then(({ facts, gallery }) => {
      if (!alive) return;
      setCtx({ id: page.id, kind: page.kind, url: listingUrl(page.id, location.href), facts });
      setGallery(gallery);
      recordFacts(page.id, facts, true);
    });
    return () => {
      alive = false;
    };
  }, [page.id]);
  useEffect(() => {
    markOpened(page.id);
  }, [page.id]);
  if (!settings || !ctx) return null;
  return <Panel ctx={ctx} settings={settings} gallery={gallery} />;
}

/* ---------------- Search pages ---------------- */

function SearchApp({ overlay, kind }: { overlay: HTMLElement; kind: ListingKind }) {
  const settings = useSettings();
  const [slots, setSlots] = useState<CardSlot[]>([]);

  useEffect(() => {
    const embedded = factsFromSearchJson(
      Array.from(document.scripts)
        .filter((s) => !s.src && (s.textContent ?? '').includes('streamController.enqueue'))
        .map((s) => s.textContent)
        .join('\n'),
      kind,
    );
    const known = new Map<HTMLElement, CardSlot>();

    const scan = () => {
      const next: CardSlot[] = [];
      for (const article of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
        const id = cardId(article);
        if (!id) continue;
        let slot = known.get(article);
        let host = article.querySelector<HTMLElement>(`:scope > [${ATTR}="card"]`);
        // A host left behind by an earlier copy of this script (extension
        // update or reload) has a closed root we can't reach: replace it.
        if (host && !mounts.has(host)) {
          host.remove();
          host = null;
        }
        if (!slot || slot.id !== id || !host) {
          if (!host) {
            const made = shadowHost('card');
            host = made.host;
            article.append(host);
            slot = undefined;
            known.set(article, (slot = makeSlot(article, id, made.mount)));
          } else {
            known.set(article, (slot = makeSlot(article, id, mounts.get(host)!)));
          }
        }
        next.push(slot!);
      }
      setSlots((prev) => (prev.length === next.length && prev.every((s, i) => s === next[i]) ? prev : next));
    };

    const makeSlot = (article: HTMLElement, id: string, mount: HTMLElement): CardSlot => {
      const href = cardUrl(article);
      const k = (href && kindFromUrl(href)) || kind;
      const fromCard = stripEmpty(factsFromCard(article, k));
      const fromJson = embedded.get(id);
      // The page's data lists every viewing with exact times; the card text
      // shows only the first. The card wins only when the data has none
      // (e.g. after Finn swapped results in place).
      if (fromJson?.viewings?.length) delete fromCard.viewings;
      const facts = { ...fromJson, ...fromCard };
      return { id, article, mount, photo: () => photoMount(article, id), ctx: { id, kind: k, url: listingUrl(id, href), facts } };
    };

    let pending = 0;
    const observer = new MutationObserver((records) => {
      // Ignore our own insertions.
      if (records.every((r) => [...r.addedNodes].every((n) => (n as HTMLElement).hasAttribute?.(ATTR)))) return;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(scan);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => observer.disconnect();
  }, []);

  if (!settings) return null;
  return <Cards slots={slots} settings={settings} overlay={overlay} />;
}

/**
 * The photo arrows' root inside a card's photo box, made the first time the
 * card is hovered or focused (CardPhotos.tsx), so a page of fifty cards
 * doesn't carry fifty more roots it may never use.
 */
function photoMount(article: HTMLElement, id: string): HTMLElement | undefined {
  const box = photoBox(article);
  // Only a box Finn has positioned: we never change Finn's own styles.
  if (!box || getComputedStyle(box).position === 'static') return undefined;
  let host = box.querySelector<HTMLElement>(`:scope > [${ATTR}="photo"]`);
  // Left by an earlier copy of this script, or by the home this card showed
  // before Finn swapped the results in place.
  if (host && (!mounts.has(host) || host.dataset.id !== id)) {
    host.remove();
    host = null;
  }
  if (host) return mounts.get(host);
  const made = shadowHost('photo', { position: 'absolute', inset: '0', zIndex: '15', pointerEvents: 'none' });
  made.host.dataset.id = id;
  box.append(made.host);
  return made.mount;
}

function stripEmpty(f: ListingFacts): ListingFacts {
  for (const k of Object.keys(f) as (keyof ListingFacts)[]) if (f[k] == null || f[k] === '') delete f[k];
  return f;
}

/* ---------------- Wiring ---------------- */

/**
 * End-to-end builds only: lets a WebDriver test read storage and trigger a
 * re-check from the page, for browsers (Firefox) where WebDriver can't drive
 * extension pages. Compiled out of store builds.
 */
function e2eBridge() {
  window.addEventListener('message', async (e) => {
    const m = e.source === window && e.data && typeof e.data === 'object' ? (e.data as { bbE2E?: string; id?: number }) : {};
    if (!m.bbE2E) return;
    let data: unknown;
    if (m.bbE2E === 'dump') data = await browser.storage.local.get(null); // whole book: e2e builds only
    if (m.bbE2E === 'recheck') data = await browser.runtime.sendMessage({ type: 'recheck-now' }).then(() => browser.storage.local.get('lastRecheck'), (err) => ({ error: String(err) }));
    if (m.bbE2E === 'badge') data = await browser.runtime.sendMessage({ type: 'e2e-badge' }).catch((err) => ({ error: String(err) }));
    window.postMessage({ bbE2EReply: m.id, data }, '*');
  });
}

export function start(ctx: ContentScriptContext) {
  if (import.meta.env.MODE === 'e2e') e2eBridge();
  const style = pageStyle();
  document.head.append(style);
  let current: { key: string; teardown: () => void; host: HTMLElement } | undefined;

  // If React re-renders the whole document (it does after a hydration
  // mismatch), our nodes get thrown out. Put them back.
  const keeper = new MutationObserver(() => {
    if (!style.isConnected) document.head.append(style);
    if (current && !current.host.isConnected) document.body.append(current.host);
  });
  keeper.observe(document.documentElement, { childList: true, subtree: true });
  ctx.onInvalidated(() => keeper.disconnect());

  // Whether the panel was open last we knew, so a listing reached by Finn's
  // in-page navigation gets its room at once, before its data has loaded.
  let panelOpen = true;
  getSettings().then((s) => {
    panelOpen = s.panelOpen;
    applyTheme(s.theme);
  });
  const off = subscribe((c) => {
    if (!c.settings) return;
    panelOpen = c.settings.panelOpen;
    if (c.settings.theme !== theme) applyTheme(c.settings.theme);
  });
  ctx.onInvalidated(off);
  const html = document.documentElement;

  const route = () => {
    const page = classifyUrl(location.href);
    if (page.type !== 'listing') html.setAttribute('data-bb-panel', 'none');
    else if (html.getAttribute('data-bb-panel') === 'none') html.setAttribute('data-bb-panel', panelOpen ? 'open' : 'closed');
    const key = page.type === 'listing' ? `l:${page.id}` : page.type === 'search' ? `s:${page.kind}` : 'other';
    if (current?.key === key) return;
    current?.teardown();
    current = undefined;
    if (page.type === 'listing') {
      const { host, mount } = shadowHost('panel');
      document.body.append(host);
      render(<ListingApp page={page} />, mount);
      current = { key, host, teardown: () => (render(null, mount), host.remove()) };
    } else if (page.type === 'search') {
      const { host, mount } = shadowHost('overlay');
      document.body.append(host);
      // The app itself has no visible root; cards and popovers are portals.
      const appRoot = document.createElement('div');
      render(<SearchApp overlay={mount} kind={page.kind} />, appRoot);
      window.addEventListener('keydown', fromPage, true);
      window.addEventListener('keydown', fromPage);
      current = {
        key,
        host,
        teardown: () => {
          window.removeEventListener('keydown', fromPage, true);
          window.removeEventListener('keydown', fromPage);
          render(null, appRoot);
          host.remove();
          document.querySelectorAll(`[${ATTR}="card"], [${ATTR}="photo"]`).forEach((n) => n.remove());
          document.querySelectorAll('[data-bb-struck]').forEach((n) => n.removeAttribute('data-bb-struck'));
        },
      };
    }
  };

  route();
  ctx.addEventListener(window, 'wxt:locationchange', route);
  ctx.onInvalidated(() => (current?.teardown(), tipHost?.remove()));
}
