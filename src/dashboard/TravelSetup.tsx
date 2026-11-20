import { MapPin, Search, TramFront, Trash2 } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { t } from '../lib/i18n';
import { MAX_PLACES, searchPlaces, type FoundPlace, type Place, type TravelState } from '../lib/travel';
import { clearTravelCache, saveTravel } from '../lib/travelStore';
import { useTravelData } from '../ui/travel';

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Turning travel time on and choosing the places to measure to. Nothing is
 * sent to Entur before the user presses "Turn on travel time", and the
 * sentence above that button says exactly what will be sent.
 */
export function TravelSetup() {
  const data = useTravelData();
  if (!data) return null;
  const { state } = data;
  const save = (next: Partial<TravelState>) => saveTravel({ ...state, ...next });

  if (!state.enabled) {
    return (
      <section class="bb-travel-setup" aria-labelledby="bb-travel-h">
        <h2 id="bb-travel-h" class="bb-serif">
          {t('travelTitle')}
        </h2>
        <p>{t('travelOffBody')}</p>
        <p class="bb-travel-privacy">{t('travelPrivacy')}</p>
        <p>
          <button type="button" class="bb-btn bb-btn--primary" onClick={async () => (await askFirefoxConsent()) && save({ enabled: true })}>
            <TramFront aria-hidden="true" />
            {t('travelTurnOn')}
          </button>
        </p>
      </section>
    );
  }

  return (
    <section class="bb-travel-setup" aria-labelledby="bb-travel-h">
      <h2 id="bb-travel-h" class="bb-serif">
        {t('travelTitle')}
      </h2>
      <p class="bb-muted">{t('travelWhen')}</p>
      <ul class="bb-places">
        {state.places.map((p) => (
          <PlaceRow
            key={p.id}
            place={p}
            onChange={(next) => save({ places: state.places.map((x) => (x.id === p.id ? next : x)) })}
            onRemove={() => save({ places: state.places.filter((x) => x.id !== p.id) })}
          />
        ))}
        {state.places.length < MAX_PLACES && (
          <li class="bb-place bb-place--new">
            <PlaceSearch
              autoFocus={state.places.length === 0}
              namePlaceholder={state.places.length ? t('travelPlaceNamePh2') : t('travelPlaceNamePh')}
              onPick={(found, label) => save({ places: [...state.places, { id: newId(), label: label || shortName(found.address), ...found }] })}
            />
          </li>
        )}
      </ul>
      <p class="bb-travel-privacy">{t('travelPrivacyOn')}</p>
      <p class="bb-row">
        <button
          type="button"
          class="bb-btn bb-btn--quiet"
          onClick={async () => {
            await save({ enabled: false });
            await clearTravelCache();
            dropFirefoxConsent();
          }}
        >
          {t('travelTurnOff')}
        </button>
        <span class="bb-small bb-muted">{t('travelOffNote')}</span>
      </p>
    </section>
  );
}

/**
 * Firefox has its own consent for sending data out of an extension
 * (data_collection_permissions). Ask for location data when the user turns
 * travel time on; older Firefox versions and Chrome don't have it.
 */
async function askFirefoxConsent(): Promise<boolean> {
  if (!import.meta.env.FIREFOX) return true;
  try {
    return await browser.permissions.request({ data_collection: ['locationInfo'] } as never);
  } catch {
    return true;
  }
}

function dropFirefoxConsent() {
  if (!import.meta.env.FIREFOX) return;
  browser.permissions.remove({ data_collection: ['locationInfo'] } as never).catch(() => {});
}

/** "Storgata 1, Oslo" → "Storgata 1". */
const shortName = (address: string) => address.split(',')[0].trim();

function PlaceRow({ place, onChange, onRemove }: { place: Place; onChange: (p: Place) => void; onRemove: () => void }) {
  const [label, setLabel] = useState(place.label);
  const [moving, setMoving] = useState(false);
  useEffect(() => setLabel(place.label), [place.label]);
  const name = place.label || shortName(place.address);
  return (
    <li class="bb-place">
      <span class="bb-place-pin" aria-hidden="true" />
      <label class="bb-field bb-place-name">
        {t('travelPlaceName')}
        <input
          type="text"
          value={label}
          maxLength={40}
          placeholder={t('travelPlaceNamePh')}
          onInput={(e) => setLabel((e.target as HTMLInputElement).value)}
          onBlur={() => label.trim() !== place.label && onChange({ ...place, label: label.trim() })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      {moving ? (
        <PlaceSearch
          autoFocus
          bare
          onPick={(found) => {
            setMoving(false);
            onChange({ ...place, ...found });
          }}
          onCancel={() => setMoving(false)}
        />
      ) : (
        <div class="bb-place-addr">
          <span class="bb-field-label">{t('travelPlaceAddress')}</span>
          <button type="button" class="bb-link" data-bb-tip={t('travelChangeAddress')} onClick={() => setMoving(true)}>
            {place.address}
          </button>
        </div>
      )}
      <button type="button" class="bb-icon-btn bb-place-x" aria-label={t('travelRemovePlace', { place: name })} data-bb-tip={t('travelRemovePlace', { place: name })} onClick={onRemove}>
        <Trash2 />
      </button>
    </li>
  );
}

/** Address search against Entur's geocoder, as a combobox. */
function PlaceSearch(props: { onPick: (p: FoundPlace, label: string) => void; onCancel?: () => void; autoFocus?: boolean; bare?: boolean; namePlaceholder?: string }) {
  const [label, setLabel] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<FoundPlace[]>([]);
  const [status, setStatus] = useState<'idle' | 'busy' | 'none' | 'error'>('idle');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!props.autoFocus) return;
    const id = setTimeout(() => (props.bare ? input.current : nameInput.current)?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) {
      setHits([]);
      setStatus('idle');
      return;
    }
    const ctl = new AbortController();
    const id = setTimeout(() => {
      setStatus('busy');
      searchPlaces(text, fetch, ctl.signal)
        .then((r) => {
          setHits(r);
          setActive(0);
          setStatus(r.length ? 'idle' : 'none');
        })
        .catch((e) => !ctl.signal.aborted && (setHits([]), setStatus('error')));
    }, 300);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q]);

  const pick = (h: FoundPlace) => {
    props.onPick(h, label.trim());
    setLabel('');
    setQ('');
    setHits([]);
  };

  const listId = useRef(`bb-place-list-${Math.random().toString(36).slice(2, 8)}`).current;
  const search = (
    <div class="bb-place-search">
      <label class="bb-field bb-field--wide">
        {t('travelPlaceAddress')}
        <span class="bb-search">
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={hits.length ? `${listId}-${active}` : undefined}
            value={q}
            placeholder={t('travelPlaceAddressPh')}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && hits.length) (e.preventDefault(), setActive((active + 1) % hits.length));
              else if (e.key === 'ArrowUp' && hits.length) (e.preventDefault(), setActive((active - 1 + hits.length) % hits.length));
              else if (e.key === 'Enter' && hits[active]) (e.preventDefault(), pick(hits[active]));
              else if (e.key === 'Escape') props.onCancel?.();
            }}
          />
        </span>
      </label>
      {hits.length > 0 && (
        <ul id={listId} role="listbox" class="bb-place-hits">
          {hits.map((h, i) => (
            <li
              key={h.address}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(h)}
            >
              <MapPin aria-hidden="true" />
              {h.address}
            </li>
          ))}
        </ul>
      )}
      <p class="bb-small bb-muted bb-place-status" aria-live="polite">
        {status === 'none' ? t('travelNoResults') : status === 'error' ? t('travelSearchFailed') : ''}
      </p>
    </div>
  );

  if (props.bare) return search;
  return (
    <>
      <span class="bb-place-pin bb-place-pin--new" aria-hidden="true" />
      <label class="bb-field bb-place-name">
        {t('travelPlaceName')}
        <input ref={nameInput} type="text" value={label} maxLength={40} placeholder={props.namePlaceholder ?? t('travelPlaceNamePh')} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} />
      </label>
      {search}
    </>
  );
}
