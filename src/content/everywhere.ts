/**
 * Marks struck-out homes anywhere on Finn. Search result cards get the full
 * card bar from the main content script; everything else that links to a
 * struck home (a card in a carousel, a favourites list, a project's units)
 * is faded and crossed through, and stays clickable.
 *
 * Kept free of UI code so it stays small on every Finn page.
 */
import { browser } from 'wxt/browser';
import { BRAND } from '../brand';
import { CARD_SELECTOR } from '../lib/finn/parse-card';
import { classifyUrl } from '../lib/finn/url';
import tipsCss from '../styles/tips.css?inline';
import { installTips, TIP } from '../ui/tips';

const MARK = `data-${BRAND.slug}-struck`;
/** Storage key the background keeps with the ruled-out finnkoder (see background.ts). */
export const STRUCK_KEY = 'struckIds';
const PREFIX = 'listing:';
// A hover note so it's clear the user, not the extension, chose this.
// Kept inline rather than importing the whole string table.
const TITLE = { nb: 'Du valgte bort denne', en: 'You ruled this out' };

function pickLocale(pref: unknown): keyof typeof TITLE {
  if (pref === 'nb' || pref === 'en') return pref;
  for (const l of navigator.languages ?? [navigator.language]) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === 'nb' || p === 'no' || p === 'nn') return 'nb';
    if (p === 'en') return 'en';
  }
  return 'nb';
}

/** The finnkode a link points to, if it points to a single listing. */
export function linkedListingId(href: string): string | undefined {
  let url: URL;
  try {
    url = new URL(href, 'https://www.finn.no');
  } catch {
    return undefined;
  }
  if (url.hostname !== 'www.finn.no') return undefined;
  const short = url.pathname.match(/^\/(\d{6,})\/?$/);
  if (short) return short[1];
  if (!/\/ad(\.html|\/)|\/item\//.test(url.pathname)) return undefined;
  const q = url.searchParams.get('finnkode');
  if (q && /^\d{5,}$/.test(q)) return q;
  return url.pathname.match(/\/(?:ad|item)\/(\d{6,})\/?$/)?.[1];
}

/** What to fade for a link: its card, if the card shows just this home. */
function containerOf(a: HTMLAnchorElement, id: string): Element {
  const card = a.closest('article, li');
  if (!card || card === document.body) return a;
  const others = [...card.querySelectorAll<HTMLAnchorElement>('a[href]')].some((x) => {
    const other = linkedListingId(x.getAttribute('href')!);
    return other && other !== id;
  });
  return others ? a : card;
}

function style(): HTMLStyleElement {
  const el = document.createElement('style');
  el.setAttribute(`data-${BRAND.slug}`, 'struck-style');
  el.textContent = `
    [${MARK}] { opacity: .45 !important; filter: grayscale(1) !important; transition: opacity .15s ease, filter .15s ease; }
    [${MARK}]:hover, [${MARK}]:focus-within { opacity: .8 !important; filter: none !important; }
    [${MARK}] :is(h2, h3, h4, [class*="title"]), a[${MARK}] {
      text-decoration: line-through !important;
      text-decoration-color: #b23f2a !important;
      text-decoration-thickness: 2px !important;
    }
  `;
  return el;
}

/** Starts marking; returns a function that undoes everything. */
export function markStruckEverywhere(): () => void {
  let struck = new Set<string>();
  const css = style();
  const marked = new Set<Element>();
  let title = TITLE.nb;

  const unmark = (el: Element) => {
    el.removeAttribute(MARK);
    el.removeAttribute(TIP);
  };

  const scan = () => {
    const page = classifyUrl(location.href);
    const own = page.type === 'listing' ? page.id : undefined;
    const next = new Set<Element>();
    if (struck.size) {
      for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        const id = linkedListingId(a.getAttribute('href')!);
        if (!id || id === own || !struck.has(id)) continue;
        // Search result cards have their own struck-out line.
        if (page.type === 'search' && a.closest(CARD_SELECTOR)) continue;
        if (a.closest(`[data-${BRAND.slug}]`)) continue;
        next.add(containerOf(a, id));
      }
    }
    for (const el of marked) if (!next.has(el)) unmark(el);
    for (const el of next) {
      if (!el.hasAttribute(MARK)) el.setAttribute(MARK, '');
      if (el.getAttribute(TIP) !== title) el.setAttribute(TIP, title);
    }
    marked.clear();
    for (const el of next) marked.add(el);
    if (marked.size && !css.isConnected) document.head.append(css);
  };

  let pending = 0;
  const schedule = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(scan);
  };
  const observer = new MutationObserver((records) => {
    // Our own attribute changes don't need another pass.
    if (records.every((r) => r.type === 'attributes')) return;
    schedule();
  });

  const load = async () => {
    // The small index the background keeps; the whole book only before the
    // background has written it once (right after an update).
    const r = await browser.storage.local.get(['settings', STRUCK_KEY]);
    title = TITLE[pickLocale((r.settings as { locale?: unknown } | undefined)?.locale)];
    const ids = r[STRUCK_KEY];
    if (Array.isArray(ids)) struck = new Set(ids.filter((id): id is string => typeof id === 'string'));
    else {
      // whole book: only until the background has written the index once.
      const all = await browser.storage.local.get(null);
      struck = new Set(
        Object.entries(all)
          .filter(([k, v]) => k.startsWith(PREFIX) && (v as { rejected?: unknown })?.rejected)
          .map(([k]) => k.slice(PREFIX.length)),
      );
    }
    schedule();
  };
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local') return;
    let touched = false;
    if (changes.settings) {
      const next = TITLE[pickLocale((changes.settings.newValue as { locale?: unknown } | undefined)?.locale)];
      if (next !== title) { title = next; touched = true; }
    }
    for (const [k, c] of Object.entries(changes)) {
      if (!k.startsWith(PREFIX)) continue;
      const id = k.slice(PREFIX.length);
      const was = struck.has(id);
      const now = !!(c.newValue as { rejected?: unknown } | undefined)?.rejected;
      if (was !== now) {
        touched = true;
        if (now) struck.add(id);
        else struck.delete(id);
      }
    }
    if (touched) schedule();
  };

  // Our own hover note, drawn in a closed shadow host so Finn's CSS can't reach it.
  let layer: HTMLElement | undefined;
  let mount: HTMLElement | undefined;
  const stopTips = installTips(document, () => {
    if (layer?.isConnected && mount) return mount;
    layer = document.createElement('div');
    layer.setAttribute(`data-${BRAND.slug}`, 'struck-tips');
    Object.assign(layer.style, { position: 'fixed', top: '0', left: '0', width: '0', height: '0', zIndex: '2147483647' });
    const root = layer.attachShadow({ mode: 'open' });
    const sheet = document.createElement('style');
    sheet.textContent = tipsCss;
    mount = document.createElement('div');
    root.append(sheet, mount);
    document.documentElement.append(layer);
    return mount;
  });

  browser.storage.onChanged.addListener(onChanged);
  observer.observe(document.body, { childList: true, subtree: true });
  load();

  return () => {
    stopTips();
    layer?.remove();
    observer.disconnect();
    browser.storage.onChanged.removeListener(onChanged);
    cancelAnimationFrame(pending);
    for (const el of marked) unmark(el);
    css.remove();
  };
}
