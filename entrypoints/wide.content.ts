import { browser } from 'wxt/browser';
import { BRAND } from '../src/brand';
import { pageSettled } from '../src/content/settle';
import { cleanIds, PHOTO_BOX, WIDE_KEY, WIDE_SIZES, wideCss, wideIds } from '../src/lib/wide';

/**
 * Search cards the user chose to see as regular cards (one photo instead of
 * two side by side, see src/lib/wide.ts). Runs at page start so the card is
 * laid out that way from the first paint, with no jump once the page loads.
 * Only a style sheet goes in before Finn's scripts have taken over the page
 * (an extra style in the head is something they step over); the photo's
 * sizes are set after, so the wider photo is drawn sharp.
 */
export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*'],
  runAt: 'document_start',
  cssInjectionMode: 'manual',
  async main(ctx) {
    const style = document.createElement('style');
    style.setAttribute(`data-${BRAND.slug}`, 'wide-style');
    let ids = new Set<string>();
    let settled = false;

    const place = () => {
      if (!style.textContent || style.isConnected) return;
      const head = document.head;
      if (head) head.append(style);
    };
    // The head may not be there yet this early.
    const early = new MutationObserver(() => {
      place();
      if (style.isConnected || !style.textContent) early.disconnect();
    });

    /** Finn picks the photo file by its `sizes`; a widened photo needs the regular card's. */
    const syncSizes = () => {
      if (!settled) return;
      for (const img of document.querySelectorAll<HTMLImageElement>(`article img[data-${BRAND.slug}-sizes]`)) {
        const id = cardId(img.closest('article'));
        if (id && ids.has(id)) continue;
        img.sizes = img.getAttribute(`data-${BRAND.slug}-sizes`) ?? '';
        img.removeAttribute(`data-${BRAND.slug}-sizes`);
      }
      for (const id of ids) {
        const link = document.querySelector(`article > a.sf-search-ad-link[href$="finnkode=${id}"]`);
        const img = link?.parentElement?.querySelector<HTMLImageElement>(`${PHOTO_BOX} > img`);
        if (!img || img.hasAttribute(`data-${BRAND.slug}-sizes`) || link!.parentElement!.querySelectorAll(PHOTO_BOX).length < 2) continue;
        img.setAttribute(`data-${BRAND.slug}-sizes`, img.getAttribute('sizes') ?? '');
        img.sizes = WIDE_SIZES;
      }
    };

    const apply = (next: string[]) => {
      ids = new Set(next);
      style.textContent = wideCss(next);
      if (!style.textContent) style.remove();
      else if (!style.isConnected) {
        place();
        if (!style.isConnected) early.observe(document, { childList: true, subtree: true });
      }
      syncSizes();
    };

    const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && WIDE_KEY in changes) apply(cleanIds(changes[WIDE_KEY].newValue));
    };
    browser.storage.onChanged.addListener(onChange);
    ctx.onInvalidated(() => {
      browser.storage.onChanged.removeListener(onChange);
      early.disconnect();
      style.remove();
    });

    apply(await wideIds());
    await pageSettled();
    if (ctx.isInvalid) return;
    early.disconnect();
    settled = true;
    syncSizes();
    // Cards come and go as the user moves between result pages, and our
    // style is thrown out if Finn ever renders the whole page again.
    let pending = 0;
    const watch = new MutationObserver(() => {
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

function cardId(article: Element | null): string | undefined {
  const href = article?.querySelector(':scope > a.sf-search-ad-link')?.getAttribute('href') ?? '';
  return href.match(/finnkode=(\d+)/)?.[1];
}
