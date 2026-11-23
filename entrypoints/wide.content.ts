import { browser } from 'wxt/browser';
import { BRAND } from '../src/brand';
import { pageSettled } from '../src/content/settle';
import { PHOTO_BOX, TWIN_CARD, WIDE_CSS, WIDE_SIZES } from '../src/lib/wide';

/**
 * Two-photo search cards shown with one big photo, when the user chose that
 * (Settings.twinPhotos, see src/lib/wide.ts). Runs at page start so the cards
 * are laid out that way from the first paint, with no jump once the page
 * loads. Only a style sheet goes in before Finn's scripts have taken over the
 * page (an extra style in the head is something they step over); the photos'
 * sizes are set after, so the wider photo is drawn sharp.
 */
export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*'],
  runAt: 'document_start',
  cssInjectionMode: 'manual',
  async main(ctx) {
    const SIZES_ATTR = `data-${BRAND.slug}-sizes`;
    const style = document.createElement('style');
    style.setAttribute(`data-${BRAND.slug}`, 'wide-style');
    style.textContent = WIDE_CSS;
    let on = false;
    let settled = false;

    const place = () => {
      if (on && !style.isConnected && document.head) document.head.append(style);
    };
    // The head may not be there yet this early.
    const early = new MutationObserver(() => {
      place();
      if (style.isConnected || !on) early.disconnect();
    });

    /** Finn picks the photo file by its `sizes`; a widened photo needs the regular card's. */
    const syncSizes = () => {
      if (!settled) return;
      if (!on) {
        for (const img of document.querySelectorAll<HTMLImageElement>(`article img[${SIZES_ATTR}]`)) {
          img.sizes = img.getAttribute(SIZES_ATTR) ?? '';
          img.removeAttribute(SIZES_ATTR);
        }
        return;
      }
      for (const card of document.querySelectorAll(TWIN_CARD)) {
        const img = card.querySelector<HTMLImageElement>(`${PHOTO_BOX} > img`);
        if (!img || img.hasAttribute(SIZES_ATTR)) continue;
        img.setAttribute(SIZES_ATTR, img.getAttribute('sizes') ?? '');
        img.sizes = WIDE_SIZES;
      }
    };

    const apply = (next: boolean) => {
      on = next;
      if (!on) style.remove();
      else {
        place();
        if (!style.isConnected) early.observe(document, { childList: true, subtree: true });
      }
      syncSizes();
    };
    const wanted = (settings: unknown) => (settings as { twinPhotos?: unknown } | undefined)?.twinPhotos === 'one';

    const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && 'settings' in changes) {
        const next = wanted(changes.settings.newValue);
        if (next !== on) apply(next);
      }
    };
    browser.storage.onChanged.addListener(onChange);
    ctx.onInvalidated(() => {
      browser.storage.onChanged.removeListener(onChange);
      early.disconnect();
      style.remove();
    });

    apply(wanted((await browser.storage.local.get('settings')).settings));
    await pageSettled();
    if (ctx.isInvalid) return;
    early.disconnect();
    settled = true;
    syncSizes();
    // Cards come and go as the user moves between result pages, and our
    // style is thrown out if Finn ever renders the whole page again.
    let pending = 0;
    const watch = new MutationObserver(() => {
      if (!on) return;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        place();
        syncSizes();
      });
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
    ctx.onInvalidated(() => watch.disconnect());
  },
});
