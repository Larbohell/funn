import './room.css';

/**
 * Listing pages only, at document_start: brings room.css (the panel's space,
 * reserved before first paint) and, when the user keeps the panel tucked
 * away, marks the page so no space is reserved. Only an attribute on <html>
 * is set, which React's hydration leaves alone; no nodes are added.
 */
export default defineContentScript({
  matches: ['https://www.finn.no/realestate/*/ad.html*', 'https://www.finn.no/realestate/*/ad/*'],
  runAt: 'document_start',
  async main() {
    const r = await browser.storage.local.get('settings').catch(() => ({}) as Record<string, unknown>);
    const s = r.settings as { panelOpen?: boolean } | undefined;
    const html = document.documentElement;
    if (s?.panelOpen === false && !html.hasAttribute('data-bb-panel')) html.setAttribute('data-bb-panel', 'closed');
  },
});
