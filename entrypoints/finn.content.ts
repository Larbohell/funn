import { start } from '../src/content/main';

export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  main(ctx) {
    start(ctx);
  },
});
