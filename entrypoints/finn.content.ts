import { start } from '../src/content/main';
import { pageSettled } from '../src/content/settle';

export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  async main(ctx) {
    await pageSettled();
    if (ctx.isInvalid) return;
    start(ctx);
  },
});
