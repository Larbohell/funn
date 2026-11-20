/**
 * Finn's ads on search pages. Our floating search UI (quick look, key card,
 * compare tray) must never sit on top of them (project legal line: we do not
 * hide Finn's ads). Ads are Finn's `<advt-component>` slots and the Google ad
 * frames inside them; they live in the side columns, in a banner above the
 * results and between result cards.
 */
import { useEffect, useState } from 'preact/hooks';

const AD_SEL = 'advt-component, iframe[id^="google_ads_iframe"]';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Finn's tall ad columns left and right of the layout. */
const SIDE_SEL = '.banners__sticky-container, .banners__skyscraper';

/** Ads on screen now, in window coordinates. */
export function adsOnScreen(opts: { sides?: boolean } = {}): Box[] {
  const out: Box[] = [];
  for (const el of document.querySelectorAll(AD_SEL)) {
    if (opts.sides === false && el.closest(SIDE_SEL)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) continue;
    if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) continue;
    out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return out;
}

/**
 * Our own docked UI (the compare tray) that the quick look must not cover
 * either. Registered elements count like ads for `freeBand`.
 */
const docked = new Set<HTMLElement>();
const listeners = new Set<() => void>();
export function dock(el: HTMLElement): () => void {
  docked.add(el);
  listeners.forEach((f) => f());
  return () => {
    docked.delete(el);
    listeners.forEach((f) => f());
  };
}

/** Layout box of a position: fixed element, ignoring transforms. */
function fixedBox(n: HTMLElement): Box {
  return { left: n.offsetLeft, top: n.offsetTop, right: n.offsetLeft + n.offsetWidth, bottom: n.offsetTop + n.offsetHeight };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Calls back whenever ads may have moved: on scroll and resize (once per
 * frame), and once a second, since ads load and grow on their own while the
 * page sits still.
 */
export function watchAds(cb: () => void): () => void {
  let frame = 0;
  // Ads that load or change size while nobody scrolls.
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => update()) : undefined;
  const watched = new Set<Element>();
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (sizes) for (const el of [...document.querySelectorAll('advt-component'), ...docked]) if (!watched.has(el)) (watched.add(el), sizes.observe(el));
      cb();
    });
  };
  update();
  listeners.add(update);
  const timer = setInterval(update, 1000);
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  return () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
    listeners.delete(update);
    sizes?.disconnect();
    window.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
  };
}

/**
 * True while one of Finn's ads is where `el` sits. The element's own layout
 * box is used (offset*, not getBoundingClientRect), so sliding it away to
 * make room does not change the answer. For position: fixed elements only.
 */
export function useAdUnder(el: { current: HTMLElement | null }, deps: unknown[] = []): boolean {
  const [under, setUnder] = useState(false);
  useEffect(
    () =>
      watchAds(() => {
        const n = el.current;
        if (!n || !n.offsetWidth) return setUnder(false);
        const box = fixedBox(n);
        setUnder(adsOnScreen().some((a) => overlaps(a, box)));
      }),
    deps,
  );
  return under;
}

/**
 * The free stretch of a column [left, right] between Finn's top bar and the
 * bottom of the window, with ads (and our docked tray) taken out: anything in
 * the upper half pushes the top down, anything in the lower half pulls the
 * bottom up.
 */
export function freeBand(left: number, right: number, top: number, bottom: number): { top: number; bottom: number } {
  const mid = window.innerHeight / 2;
  const ours = [...docked].filter((n) => n.isConnected && n.offsetWidth && getComputedStyle(n).visibility !== 'hidden').map(fixedBox);
  const hits = (a: Box) => !(a.right <= left || a.left >= right || a.bottom <= top || a.top >= bottom);
  // The side ad columns may be overlapped (Lars okayed it, 2026-11-20); the
  // banner above the results and ads between result cards may not.
  for (const a of adsOnScreen({ sides: false })) {
    if (!hits(a)) continue;
    if ((a.top + a.bottom) / 2 < mid) top = Math.max(top, a.bottom + 12);
    else bottom = Math.min(bottom, a.top - 12);
  }
  // The tray is docked to the bottom edge.
  for (const a of ours) if (hits(a)) bottom = Math.min(bottom, a.top - 12);
  return { top, bottom };
}
