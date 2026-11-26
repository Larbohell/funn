import { browser } from 'wxt/browser';
import { ALARM, ALARM_PERIOD_MIN, recheckRound, unseenChanges } from '../src/lib/recheck';
import type { TrackedListing } from '../src/lib/types';
import { getListings, getSeenAt, getSettings, migrateStoredLoan, recordFacts, saveSettings, setLastRecheck, subscribe } from '../src/lib/store';
import { browserLocale } from '../src/lib/browserLocale';
import { travelRoute, travelTimes } from '../src/lib/travelJob';
import { STRUCK_KEY } from '../src/content/everywhere';
import { SAVED_COUNT_KEY } from '../src/lib/savedCount';
import { buildRelistIndex, RELIST_INDEX_KEY } from '../src/lib/relisting';
import { PLANNED_KEY, plannedIds } from '../src/lib/viewings';

/** Opens the book (dashboard), reusing a tab that already shows it. */
async function openDashboard(hash = '') {
  const base = browser.runtime.getURL('/dashboard.html');
  const safeHash = /^[a-z]+(=([\d,]+|start))?$/.test(hash) ? hash : '';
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

/** A new install speaks the browser's language: bokmål if Norwegian, else English. */
async function startLanguage() {
  try {
    const { settings } = await browser.storage.local.get('settings');
    if ((settings as { locale?: string } | undefined)?.locale) return;
    await saveSettings({ locale: browserLocale(browser.i18n.getUILanguage(), navigator.languages) });
  } catch {
    // Bokmål, the default, if the browser can't tell.
  }
}

let running: Promise<unknown> | undefined;
let lastForced = 0;
const FORCE_GAP_MS = 60_000;

/** A message from one of our own pages (the book), not a content script. */
function fromExtensionPage(sender: { url?: string }): boolean {
  // End-to-end builds let the test drive this from a page (see e2eBridge).
  if (import.meta.env.MODE === 'e2e') return true;
  const origin = browser.runtime.getURL('/');
  return typeof sender.url === 'string' && sender.url.startsWith(origin);
}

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
/** Last change count, struck state and address per listing, to skip note-only edits. */
const badgeKeys = new Map<string, string>();
function badgeRelevant(id: string, l: TrackedListing | undefined): boolean {
  // The address and calendar are here for the indexes (updateIndexes).
  const key = l ? `${l.changes.length}:${l.changes.at(-1)?.at ?? 0}:${l.rejected ? 1 : 0}:${l.facts.address ?? ''}:${l.calendar?.length ?? 0}` : '';
  if (badgeKeys.get(id) === key) return false;
  badgeKeys.set(id, key);
  return true;
}

/**
 * Small indexes kept beside the book so content scripts on Finn pages read a
 * short list, not the whole book: the ruled-out finnkoder (struck.content.ts,
 * on every Finn page), homes by street address (relisting checks on search
 * pages), homes with a viewing in the calendar (clash marks on search pages)
 * and how many homes are saved (the ribbon on search pages). Written only when they change.
 */
const lastIndex: Record<string, string> = {};
async function updateIndexes(listings: Map<string, TrackedListing>) {
  const next = {
    [STRUCK_KEY]: [...listings.values()].filter((l) => l.rejected).map((l) => l.id).sort(),
    [RELIST_INDEX_KEY]: buildRelistIndex(listings.values()),
    [PLANNED_KEY]: plannedIds(listings.values()),
    [SAVED_COUNT_KEY]: [...listings.values()].filter((l) => !l.rejected).length,
  };
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(next)) {
    const json = JSON.stringify(v);
    if (lastIndex[k] !== json) patch[k] = v;
    lastIndex[k] = json;
  }
  if (Object.keys(patch).length) await browser.storage.local.set(patch);
}

async function updateBadge() {
  const [listings, seenAt] = await Promise.all([getListings(), getSeenAt()]);
  updateIndexes(listings).catch(() => {});
  const n = unseenChanges(listings.values(), seenAt).length;
  await browser.action.setBadgeText({ text: n ? String(Math.min(n, 99)) : '' });
  await browser.action.setBadgeBackgroundColor({ color: '#2f5d50' });
  browser.action.setBadgeTextColor?.({ color: '#fbf8f2' })?.catch?.(() => {});
}

/**
 * Coalesces bursts of writes (a search page refreshing many followed homes,
 * a re-check round) into one badge update, since each update reads the
 * whole book.
 */
let badgeTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleBadge() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => {
    badgeTimer = undefined;
    updateBadge();
  }, 400);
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
    const m = msg && typeof msg === 'object' ? (msg as { type?: unknown; hash?: unknown }) : {};
    if (m.type === 'open-dashboard') return openDashboard(typeof m.hash === 'string' ? m.hash : '').then(() => true);
    // Fetching from Finn on demand is for the book only, never a content
    // script (which runs inside a web page), and at most once a minute.
    if (m.type === 'recheck-now' && fromExtensionPage(sender)) {
      if (Date.now() - lastForced < FORCE_GAP_MS) return (running ?? Promise.resolve()).then(() => true);
      lastForced = Date.now();
      return recheck(true).then(() => true);
    }
    // Travel time (opt-in): only coordinates come in, checked in travelTimes.
    if (m.type === 'travel-times') return travelTimes((m as { points?: unknown }).points).then(() => true);
    // The legs of one journey the user opened: a home's coordinates and a saved place's id.
    if (m.type === 'travel-route') return travelRoute((m as { home?: unknown }).home, (m as { place?: unknown }).place);
    if (import.meta.env.MODE === 'e2e' && m.type === 'e2e-badge') return browser.action.getBadgeText({});
    return undefined;
  });
  browser.runtime.onInstalled.addListener((details) => {
    ensureAlarm();
    if (details.reason === 'install') startLanguage().finally(() => openDashboard('welcome'));
    // Per-home photo layout from a build that never reached the stores; now one setting.
    if (details.reason === 'update') browser.storage.local.remove('wideCards').catch(() => {});
  });
  browser.runtime.onStartup.addListener(() => ensureAlarm());
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) recheck();
  });
  subscribe((c) => {
    if (c.seenAt !== undefined || [...c.listings].some(([id, l]) => badgeRelevant(id, l))) scheduleBadge();
  });
  migrateStoredLoan().catch(() => {});
  ensureAlarm();
  updateBadge();
});
