/**
 * Where Finn's own fixed chrome ends at the top of the window.
 *
 * Finn's top bar is a `<finn-topbar>` placeholder whose real header lives
 * in its shadow root with `position: fixed`, so it stays on screen while
 * the placeholder scrolls away. We look at what sits at the top-left edge
 * of the window (piercing open shadow roots) and take the bottom of any
 * fixed or sticky bar there. This also follows bars that hide on scroll.
 */
const OURS = '[data-boligbok]';

export function finnTopInset(): number {
  let inset = 0;
  const seen = new Set<Element>();
  const consider = (el: Element) => {
    for (let n: Element | null = el; n; n = n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null)) {
      if (seen.has(n)) break;
      seen.add(n);
      if (n.matches(OURS)) return;
      const pos = getComputedStyle(n).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      const r = n.getBoundingClientRect();
      // A bar across the top, not a modal or a full-screen layer.
      if (r.top <= 1 && r.bottom > 0 && r.height < 240 && r.width >= window.innerWidth * 0.5) inset = Math.max(inset, r.bottom);
    }
  };
  const visit = (root: Document | ShadowRoot, depth: number) => {
    for (const el of root.elementsFromPoint(8, 2)) {
      consider(el);
      if (el.shadowRoot && depth < 4) visit(el.shadowRoot, depth + 1);
    }
  };
  visit(document, 0);
  return Math.round(inset);
}

/** Calls back with the inset now and whenever it may have changed. */
export function watchTopInset(cb: (px: number) => void): () => void {
  let frame = 0;
  let last = -1;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const v = finnTopInset();
      if (v !== last) cb((last = v));
    });
  };
  update();
  // Late-loading top bars and banners.
  const timers = [300, 1000, 2500].map((ms) => setTimeout(update, ms));
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  return () => {
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    window.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
  };
}

/**
 * Finn's search layout: filters and results, between the ad columns. Our
 * floating search UI stays inside it so it never covers Finn's ads.
 */
export function resultsBox(): DOMRect | undefined {
  if (window.innerWidth < 1024) return undefined;
  const list = document.querySelector('.sf-result-list');
  let grid = list?.parentElement ?? null;
  while (grid && getComputedStyle(grid).display !== 'grid') grid = grid.parentElement;
  const r = grid?.getBoundingClientRect();
  return r && r.width > 400 ? r : undefined;
}
