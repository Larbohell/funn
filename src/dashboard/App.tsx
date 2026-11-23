import { useEffect, useState } from 'preact/hooks';
import { Heart } from 'lucide-preact';
import { CalendarAskHost } from '../ui/CalendarAsk';
import { browser } from 'wxt/browser';
import { BRAND } from '../brand';
import { t, getLocale } from '../lib/i18n';
import type { ListingKind } from '../lib/types';
import { useAllListings, useSettings } from '../ui/state';
import { Changes } from './Changes';
import { Compare } from './Compare';
import { Homes } from './Homes';
import { Money } from './Money';
import { Agreement } from './Agreement';
import { SettingsView } from './SettingsView';
import { BookPhotosHost } from './BookPhotos';
import { applyBookTheme } from './theme';

const FINN_ORIGIN = 'https://www.finn.no/*';

export type View = 'homes' | 'map' | 'compare' | 'viewings' | 'money' | 'settings' | 'agreement';

interface Route {
  view: View;
  ids: string[];
}

function parseHash(): Route {
  const h = location.hash.replace(/^#/, '');
  const [view, rest] = h.split('=');
  if (view === 'compare') return { view, ids: (rest ?? '').split(',').filter((x) => /^\d+$/.test(x)) };
  if (view === 'money' || view === 'settings') return { view, ids: [] };
  // The samboeravtale, optionally for one saved home (#agreement=<finnkode>).
  if (view === 'agreement') return { view, ids: /^\d+$/.test(rest ?? '') ? [rest] : [] };
  // Viewings and the map used to be tabs of their own; they are now views
  // inside Homes, and older links and bookmarks open that view.
  if (view === 'viewings' || view === 'map') return { view, ids: [] };
  // Older links and bookmarks: loan offers now live under Money.
  if (view === 'offers') return { view: 'money', ids: [] };
  return { view: 'homes', ids: [] };
}

export function go(view: View, ids: string[] = []) {
  location.hash = view === 'compare' && ids.length ? `compare=${ids.join(',')}` : view;
}

export function App() {
  const settings = useSettings();
  const book = useAllListings();
  const [route, setRoute] = useState(parseHash);
  const [kind, setKind] = useState<ListingKind>(() => (sessionStorageGet('bb-kind') as ListingKind) || 'buy');
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem('bb-kind', kind);
    } catch {
      /* private mode */
    }
  }, [kind]);

  // Open on the side that actually has homes.
  useEffect(() => {
    if (!book) return;
    const counts = countKinds(book);
    if (counts[kind] === 0 && counts[kind === 'buy' ? 'rent' : 'buy'] > 0) setKind(kind === 'buy' ? 'rent' : 'buy');
  }, [book === undefined]);

  useEffect(() => {
    if (settings) applyBookTheme(settings.theme);
  }, [settings?.theme]);

  useEffect(() => {
    document.documentElement.lang = getLocale() === 'nb' ? 'nb' : 'en';
    document.title = `${BRAND.name} · ${t(route.view === 'homes' ? 'homes' : route.view)}`;
  }, [route.view, settings?.locale]);

  // Firefox treats site access as optional; without it nothing shows on Finn.
  const [access, setAccess] = useState(true);
  useEffect(() => {
    browser.permissions.contains({ origins: [FINN_ORIGIN] }).then(setAccess).catch(() => setAccess(true));
  }, []);

  if (!settings || !book) return null;
  const counts = countKinds(book);
  const onHomes = route.view === 'homes' || route.view === 'viewings' || route.view === 'map';

  const nav: [View, string][] = [
    ['homes', t('homes')],
    ['compare', t('compare')],
    ['money', t('money')],
    ['settings', t('settings')],
  ];

  return (
    <div class="bb-root bb-app">
      <CalendarAskHost inBook />
      <header class="bb-mast">
        <div class="bb-mast-inner">
          <h1 class="bb-wordmark-h">
            <a class="bb-wordmark" href="#homes">
              {BRAND.name}
              <span class="bb-tagline">{t('tagline')}</span>
            </a>
          </h1>
          <nav class="bb-nav" aria-label={BRAND.name}>
            {nav.map(([v, label]) => (
              <a key={v} href={`#${v}`} aria-current={route.view === v || (v === 'homes' && onHomes) || (v === 'money' && route.view === 'agreement') ? 'page' : undefined} onClick={(e) => (e.preventDefault(), go(v, v === 'compare' && selected.length <= 5 ? selected : []))}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main class="bb-main">
        {!access && (
          <div class="bb-access" role="alert">
            <p>{t('needsAccess')}</p>
            <button
              type="button"
              class="bb-btn bb-btn--primary"
              onClick={() => browser.permissions.request({ origins: [FINN_ORIGIN] }).then(setAccess)}
            >
              {t('grantAccess')}
            </button>
          </div>
        )}
        {onHomes && <Changes book={book} settings={settings} />}
        {onHomes && book.size > 0 && (
          <div class="bb-kind" role="tablist" aria-label={`${t('buy')} / ${t('rent')}`}>
            {(['buy', 'rent'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                onClick={() => {
                  setKind(k);
                  setSelected([]);
                }}
              >
                {t(k === 'buy' ? 'kindBuy' : 'kindRent')}
                <span class="bb-kind-n bb-num">{counts[k]}</span>
              </button>
            ))}
          </div>
        )}
        {onHomes && <Homes book={book} settings={settings} kind={kind} selected={selected} setSelected={setSelected} mode={route.view === 'viewings' ? 'viewings' : route.view === 'map' ? 'map' : 'list'} />}
        {route.view === 'compare' && (
          <Compare book={book} settings={settings} ids={route.ids.length ? route.ids : selected.length <= 5 ? selected : []} tooMany={route.ids.length ? 0 : selected.length > 5 ? selected.length : 0} kind={kind} />
        )}
        {route.view === 'money' && <Money book={book} settings={settings} />}
        {route.view === 'agreement' && <Agreement book={book} settings={settings} homeId={route.ids[0]} />}
        {route.view === 'settings' && <SettingsView book={book} settings={settings} />}
      </main>
      <BookPhotosHost />
      <footer class="bb-foot">
        <p>{t('aboutBody')}</p>
        <p class="bb-made">
          {t('madeByBefore')}
          <Heart class="bb-made-heart" aria-label={t('madeByLove')} role="img" />
          {t('madeByAfter')}
          <span class="bb-made-sep" aria-hidden="true"> · </span>
          <a class="bb-link" href={`mailto:funn@larshellesy.lt?subject=${encodeURIComponent(`${BRAND.name} ${browser.runtime.getManifest().version}`)}`}>
            {t('feedback')}
          </a>
        </p>
      </footer>
    </div>
  );
}

function countKinds(book: Map<string, { kind: ListingKind }>) {
  const c = { buy: 0, rent: 0 };
  for (const l of book.values()) c[l.kind]++;
  return c;
}

function sessionStorageGet(k: string): string | null {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}
