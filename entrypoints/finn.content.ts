import { start } from '../src/content/main';

export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  async main(ctx) {
    // Finn hydrates its React pages after load. Touching the DOM before that
    // makes React throw the page away and render it again, so wait.
    if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true }));
    await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 1000 }) : setTimeout(r, 300)));
    if (ctx.isInvalid) return;
    start(ctx);
  },
});
