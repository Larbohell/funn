/**
 * Clicks on the photos in Finn's own listing (the big carousel, thumbnails,
 * floor plans) open the photo in our viewer instead of Finn's.
 *
 * Only a plain left click on an image we know from this listing's gallery is
 * taken over. Finn's buttons on top of the photos (carousel arrows, heart,
 * share, calendar) still work, a swipe through the carousel is left alone,
 * and modifier clicks keep their usual meaning.
 */
import { BRAND } from '../brand';
import { photoKey, type Gallery } from '../lib/finn/media';
import { safeImageUrl } from '../lib/sanitize';
import type { GalleryTab } from '../ui/Gallery';

/** Our own shadow hosts (main.tsx); their roots are closed, so we can't look inside. */
const OURS = `[data-${BRAND.slug}]`;
const CONTROLS = 'button, [role="button"], input, select, textarea, label, a[href], [contenteditable="true"]';
/** Further than this between press and release is a swipe, not a click. */
const SWIPE_PX = 8;

/** The Finn image address an element shows, as an <img> or a background. */
function imageOf(el: Element): string | undefined {
  if (el instanceof HTMLImageElement) return el.currentSrc || el.src;
  if (el instanceof HTMLElement) {
    const bg = el.style.backgroundImage;
    const m = bg && /url\(["']?([^"')]+)["']?\)/.exec(bg);
    if (m) return m[1];
  }
  return undefined;
}

/** The key of a photo in `known` that the click landed on, if any. */
function photoAt(x: number, y: number, known: Map<string, GalleryTab>): string | undefined {
  const stack = document.elementsFromPoint(x, y);
  // Look only at the few topmost layers: a photo far below an overlay or a
  // dialog isn't what the user clicked.
  for (const el of stack.slice(0, 8)) {
    if (el.closest(OURS)) return undefined;
    if (el.closest(CONTROLS)) return undefined;
    const src = imageOf(el);
    if (!src) continue;
    const safe = safeImageUrl(src.split('?')[0]);
    const key = safe && photoKey(safe);
    if (key && known.has(key)) return key;
  }
  return undefined;
}

export function finnPhotoClicks(gallery: Gallery, open: (tab: GalleryTab, uri: string) => void): () => void {
  const known = new Map<string, GalleryTab>();
  for (const p of gallery.photos) known.set(p.uri, 'photos');
  for (const p of gallery.floorPlans) known.set(p.uri, 'plans');
  if (!known.size) return () => {};

  let down: { x: number; y: number } | undefined;
  const onDown = (e: PointerEvent) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY } : undefined;
  };
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
    // Our own UI lives in shadow roots; a click there targets the host.
    const target = e.target as Element | null;
    if (!target?.closest || target.closest(OURS)) return;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > SWIPE_PX) return;
    const key = photoAt(e.clientX, e.clientY, known);
    if (!key) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open(known.get(key)!, key);
  };
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('click', onClick, true);
  return () => {
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('click', onClick, true);
  };
}
