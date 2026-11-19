/**
 * Finn hydrates its React pages after load. Touching the DOM before that
 * makes React throw the page away and render it again, so content scripts
 * wait for this first.
 */
export async function pageSettled(): Promise<void> {
  if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true }));
  await quiet(300, 3000);
  await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 1000 }) : setTimeout(r, 300)));
}

/**
 * Resolves once the page has gone `ms` without DOM changes, or after `max`.
 * React hydrates after the module scripts and route chunks have loaded, which
 * can be after the load event when images fail or come from cache; the burst
 * of client-only rendering that follows is the best outside sign it's done.
 */
function quiet(ms: number, max: number): Promise<void> {
  return new Promise((resolve) => {
    let timer = window.setTimeout(done, ms);
    const cap = window.setTimeout(done, max);
    const obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(done, ms);
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    function done() {
      obs.disconnect();
      clearTimeout(timer);
      clearTimeout(cap);
      resolve();
    }
  });
}
