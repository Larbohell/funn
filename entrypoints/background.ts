import { browser } from 'wxt/browser';
import { ALARM, ALARM_PERIOD_MIN, recheckRound, unseenChanges } from '../src/lib/recheck';
import { getListings, getSeenAt, getSettings, recordFacts, setLastRecheck, subscribe } from '../src/lib/store';

/** Opens the book (dashboard), reusing a tab that already shows it. */
async function openDashboard(hash = '') {
  const base = browser.runtime.getURL('/dashboard.html');
  const safeHash = /^[a-z]+(=[\d,]+)?$/.test(hash) ? hash : '';
  const url = safeHash ? `${base}#${safeHash}` : base;
  // runtime.getContexts finds our own tabs without the "tabs" permission.
  const rt = browser.runtime as unknown as {
    getContexts?: (f: { contextTypes: string[] }) => Promise<{ tabId: number; windowId: number; documentUrl?: string }[]>;
  };
  const contexts = rt.getContexts ? await rt.getContexts({ contextTypes: ['TAB'] }).catch(() => []) : [];
  const existing = contexts.find((c) => c.documentUrl?.startsWith(base) && c.tabId >= 0);
  if (existing) {
    await browser.tabs.update(existing.tabId, { active: true, ...(safeHash ? { url } : {}) });
    await browser.windows.update(existing.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url });
  }
}

let running: Promise<unknown> | undefined;

/** One round of re-checks; never two at once. */
function recheck(force = false) {
  running ??= (async () => {
    try {
      const settings = await getSettings();
      if (!settings.autoCheck && !force) return;
      const result = await recheckRound({ getListings: () => getListings(), recordFacts }, { force });
      await setLastRecheck({ at: Date.now(), ...result });
    } finally {
      running = undefined;
    }
  })();
  return running;
}

/** The toolbar badge counts changes the user hasn't looked at yet. */
async function updateBadge() {
  const [listings, seenAt] = await Promise.all([getListings(), getSeenAt()]);
  const n = unseenChanges(listings.values(), seenAt).length;
  await browser.action.setBadgeText({ text: n ? String(Math.min(n, 99)) : '' });
  await browser.action.setBadgeBackgroundColor({ color: '#2f5d50' });
  browser.action.setBadgeTextColor?.({ color: '#fbf8f2' })?.catch?.(() => {});
}

async function ensureAlarm() {
  const existing = await browser.alarms.get(ALARM);
  if (!existing) await browser.alarms.create(ALARM, { periodInMinutes: ALARM_PERIOD_MIN, delayInMinutes: 1 });
}

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => openDashboard());
  browser.runtime.onMessage.addListener((msg: unknown, sender) => {
    // Only our own pages and content scripts can talk to us.
    if (sender.id !== browser.runtime.id) return undefined;
    const m = msg as { type?: string; hash?: string };
    if (m?.type === 'open-dashboard') return openDashboard(String(m.hash ?? '')).then(() => true);
    if (m?.type === 'recheck-now') return recheck(true).then(() => true);
    return undefined;
  });
  browser.runtime.onInstalled.addListener((details) => {
    ensureAlarm();
    if (details.reason === 'install') openDashboard('welcome');
  });
  browser.runtime.onStartup.addListener(() => ensureAlarm());
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) recheck();
  });
  subscribe((c) => {
    if (c.listings.size || c.seenAt !== undefined) updateBadge();
  });
  ensureAlarm();
  updateBadge();
});
