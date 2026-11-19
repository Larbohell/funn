import { browser } from 'wxt/browser';

/** Opens the book (dashboard), reusing a tab that already shows it. */
async function openDashboard(hash = '') {
  const base = browser.runtime.getURL('/dashboard.html');
  const url = hash ? `${base}#${hash}` : base;
  // runtime.getContexts finds our own tabs without the "tabs" permission.
  const rt = browser.runtime as unknown as {
    getContexts?: (f: { contextTypes: string[] }) => Promise<{ tabId: number; windowId: number; documentUrl?: string }[]>;
  };
  const contexts = rt.getContexts ? await rt.getContexts({ contextTypes: ['TAB'] }).catch(() => []) : [];
  const existing = contexts.find((c) => c.documentUrl?.startsWith(base) && c.tabId >= 0);
  if (existing) {
    await browser.tabs.update(existing.tabId, { active: true, ...(hash ? { url } : {}) });
    await browser.windows.update(existing.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url });
  }
}

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => openDashboard());
  browser.runtime.onMessage.addListener((msg: unknown) => {
    const m = msg as { type?: string; hash?: string };
    if (m?.type === 'open-dashboard') return openDashboard(m.hash).then(() => true);
    return undefined;
  });
  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') openDashboard('welcome');
  });
});
