import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { type LucideIcon, Bike, Bus, ChevronDown, Footprints, MapPin, Plane, Ship, TrainFront, TrainFrontTunnel, TramFront } from 'lucide-preact';
import { coordKey, lookup, placeKey, type LatLng, type Place, type Route, type RouteLeg } from '../lib/travel';
import { dateFormat, tag } from '../lib/format';
import { t, type StringKey } from '../lib/i18n';
import { minutesLabel, travelActive, travelLines, type TravelView } from './travel';

/**
 * "34 min til jobb" under a home, one line per saved place. With `routes`,
 * each line opens to show the journey itself: when to leave, which lines,
 * where to change.
 */
export function TravelLines({ home, travel, class: cls, routes }: { home: Partial<LatLng> | undefined; travel: TravelView | undefined; class?: string; routes?: boolean }) {
  const [open, setOpen] = useState<string>();
  if (!travelActive(travel) || home?.lat == null || home?.lng == null) return null;
  const rows = lookup(home as LatLng, travel.state.places, travel.cache);
  const lines = travelLines(rows);
  return (
    <ul class={`bb-travel${cls ? ` ${cls}` : ''}`}>
      {lines.map((l, i) => {
        const place = rows[i].place;
        const canOpen = routes && typeof rows[i].min === 'number';
        const id = `bb-route-${placeKey(place).replace(/\W/g, '')}`;
        const isOpen = canOpen && open === place.id;
        return (
          <li key={place.id} class={l.pending ? 'is-pending' : l.none ? 'is-none' : undefined} aria-busy={l.pending || undefined}>
            {canOpen ? (
              <button
                type="button"
                class="bb-travel-toggle"
                aria-expanded={isOpen}
                aria-controls={isOpen ? id : undefined}
                aria-label={`${l.text}. ${t('routeShow', { place: place.label || place.address })}`}
                onClick={() => setOpen(isOpen ? undefined : place.id)}
              >
                <TramFront aria-hidden="true" />
                <span>{l.text}</span>
                <ChevronDown class="bb-travel-chev" aria-hidden="true" />
              </button>
            ) : (
              <>
                <TramFront aria-hidden="true" />
                <span>{l.text}</span>
              </>
            )}
            {isOpen && <RouteDetails id={id} home={home as LatLng} place={place} />}
          </li>
        );
      })}
    </ul>
  );
}

type Answer = { route: Route | null } | { error: true };

/** Journeys already shown on this page, so opening a line again is instant. */
const shown = new Map<string, Answer>();

function RouteDetails({ id, home, place }: { id: string; home: LatLng; place: Place }) {
  const key = `${coordKey(home)}>${placeKey(place)}`;
  const [answer, setAnswer] = useState<Answer | undefined>(() => shown.get(key));
  useEffect(() => {
    if (answer && !('error' in answer)) return;
    let alive = true;
    setAnswer(undefined);
    browser.runtime
      .sendMessage({ type: 'travel-route', home: { lat: home.lat, lng: home.lng }, place: place.id })
      .then((a: Answer | undefined) => {
        const res: Answer = a && ('route' in a || 'error' in a) ? a : { error: true };
        if (!('error' in res)) shown.set(key, res);
        if (alive) setAnswer(res);
      })
      .catch(() => alive && setAnswer({ error: true }));
    return () => {
      alive = false;
    };
  }, [key]);

  const name = place.label || place.address;
  return (
    <div class="bb-route" id={id} aria-live="polite">
      {!answer ? (
        <p class="bb-route-note" aria-busy="true">
          {t('routeLoading')}
        </p>
      ) : 'error' in answer ? (
        <p class="bb-route-note">{t('routeFailed')}</p>
      ) : !answer.route ? (
        <p class="bb-route-note">{t('routeNone')}</p>
      ) : (
        <RouteView route={answer.route} place={name} />
      )}
    </div>
  );
}

const clock = (iso: string) => dateFormat(tag(), { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).format(new Date(iso));

const MODE_ICON: Record<string, LucideIcon> = {
  foot: Footprints,
  bus: Bus,
  coach: Bus,
  tram: TramFront,
  metro: TrainFrontTunnel,
  rail: TrainFront,
  water: Ship,
  air: Plane,
  bicycle: Bike,
};
const KNOWN_MODES = ['bus', 'coach', 'tram', 'metro', 'rail', 'water', 'air', 'bicycle'];

const modeName = (mode: string) => t(`routeMode_${KNOWN_MODES.includes(mode) ? mode : 'other'}` as StringKey);

/** Short walks inside one stop (a few metres between platforms) say nothing worth a row. */
const worthShowing = (l: RouteLeg) => l.mode !== 'foot' || l.meters >= 40;

function RouteView({ route, place }: { route: Route; place: string }) {
  const legs = route.legs.filter(worthShowing);
  return (
    <>
      <ol class="bb-route-legs">
        {legs.map((l, i) => {
          const Icon = MODE_ICON[l.mode] ?? Bus;
          const walk = l.mode === 'foot';
          return (
            <li key={i} class={`bb-route-leg${walk ? ' is-walk' : ''}`}>
              <time class="bb-route-time bb-num" dateTime={l.start}>
                {clock(l.start)}
              </time>
              <span class="bb-route-ico">
                <Icon aria-hidden="true" />
              </span>
              <span class="bb-route-what">
                {walk ? (
                  t('routeWalk', { to: l.to || place })
                ) : (
                  <>
                    <strong>
                      {modeName(l.mode)}
                      {l.line ? ` ${l.line}` : ''}
                    </strong>
                    {l.towards && ` ${t('routeTowards', { to: l.towards })}`}
                    {(l.from || l.to) && (
                      <span class="bb-route-stops">
                        {l.from}
                        {l.from && l.to && ' – '}
                        {l.to}
                      </span>
                    )}
                  </>
                )}
              </span>
              <span class="bb-route-min bb-num">{minutesLabel(l.min)}</span>
            </li>
          );
        })}
        <li class="bb-route-leg is-end">
          <time class="bb-route-time bb-num" dateTime={route.end}>
            {clock(route.end)}
          </time>
          <span class="bb-route-ico">
            <MapPin aria-hidden="true" />
          </span>
          <span class="bb-route-what">{t('routeArrive', { place })}</span>
        </li>
      </ol>
      <p class="bb-route-note">{t('routeAssume')}</p>
    </>
  );
}
