import { useEffect, useState } from 'preact/hooks';
import { Heart } from 'lucide-preact';
import { CalendarAskHost } from '../ui/CalendarAsk';
import { browser } from 'wxt/browser';
import { BRAND } from '../brand';
import { t, getLocale } from '../lib/i18n';
import { aimKind, countKinds, guessAim, otherKind } from '../lib/aim';
import { settleAim } from '../lib/store';
import { useAllListings, useSettings } from '../ui/state';
import { AimAsk, OtherKind } from './Aim';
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
  // #money=start opens the walk-through, from the welcome page or a search card.
  if (view === 'money') return { view, ids: rest === 'start' ? ['start'] : [] };
  if (view === 'settings') return { view, ids: [] };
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
  location.hash = (view === 'compare' || view === 'money') && ids.length ? `${view}=${ids.join(',')}` : view;
}

export function App() {
  const settings = useSettings();
  const book = useAllListings();
  const [route, setRoute] = useState(parseHash);
  // Homes saved while hunting the other way (to rent while buying, or the
  // other way round) stay in the book, one quiet link away.
  const [showOther, setShowOther] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Not said yet whether buying or renting: homes all of one kind answer it.
  useEffect(() => {
    if (book && settings?.aim === 'ask' && guessAim(countKinds(book.values()))) void settleAim();
  }, [book, settings?.aim]);

  useEffect(() => {
    setShowOther(false);
    setSelected([]);
  }, [settings?.aim]);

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
  const counts = countKinds(book.values());
  const aim = aimKind(settings);
  const other = otherKind(aim);
  const kind = showOther && counts[other] > 0 ? other : aim;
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
        {onHomes && settings.aim === 'ask' && counts.buy > 0 && counts.rent > 0 && <AimAsk />}
        {onHomes && kind !== aim && <OtherKind kind={kind} n={counts[kind]} showing onToggle={() => (setShowOther(false), setSelected([]))} />}
        {onHomes && <Homes book={book} settings={settings} kind={kind} selected={selected} setSelected={setSelected} mode={route.view === 'viewings' ? 'viewings' : route.view === 'map' ? 'map' : 'list'} />}
        {onHomes && kind === aim && settings.aim !== 'ask' && counts[other] > 0 && <OtherKind kind={other} n={counts[other]} onToggle={() => (setShowOther(true), setSelected([]))} />}
        {route.view === 'compare' && (
          <Compare book={book} settings={settings} ids={route.ids.length ? route.ids : selected.length <= 5 ? selected : []} tooMany={route.ids.length ? 0 : selected.length > 5 ? selected.length : 0} kind={kind} />
        )}
        {route.view === 'money' && <Money key={route.ids[0] ?? ''} book={book} settings={settings} start={route.ids[0] === 'start'} />}
        {route.view === 'agreement' && <Agreement book={book} settings={settings} homeId={route.ids[0]} />}
        {route.view === 'settings' && <SettingsView book={book} settings={settings} />}
      </main>
      <BookPhotosHost />
      <footer class="bb-foot">
        <p class="bb-made">
          {t('madeByBefore')}
          <Heart class="bb-made-heart" fill="currentColor" aria-label={t('madeByLove')} role="img" />
          {t('madeByAfter')}
        </p>
        <p class="bb-foot-about">
          {t('aboutBody')}{' '}
          <a class="bb-link" href={`mailto:funn@larshellesy.lt?subject=${encodeURIComponent(`${BRAND.name} ${browser.runtime.getManifest().version}`)}`}>
            {t('feedback')}
          </a>
        </p>
      </footer>
    </div>
  );
}
