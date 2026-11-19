import { markStruckEverywhere } from '../src/content/everywhere';
import { pageSettled } from '../src/content/settle';

/**
 * A small script on all of Finn: homes the user struck out are greyed and
 * crossed through wherever Finn shows them (front page, recommendations,
 * favourites, a project's units, "similar homes"), not only in searches.
 */
export default defineContentScript({
  matches: ['https://www.finn.no/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  async main(ctx) {
    await pageSettled();
    if (ctx.isInvalid) return;
    ctx.onInvalidated(markStruckEverywhere());
  },
});
