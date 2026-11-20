import { ExternalLink, X } from 'lucide-preact';
import { useMemo, useState } from 'preact/hooks';
import { monthlyCost } from '../lib/cost';
import { listingUrl } from '../lib/finn/url';
import { kr, placeLine } from '../lib/format';
import { t, tn } from '../lib/i18n';
import { hasCoord } from '../lib/travel';
import type { ListingKind, Settings, TagColor, TrackedListing } from '../lib/types';
import { TagMarks, tagLabel } from '../ui/components';
import { SlippyMap } from '../ui/SlippyMap';
import { travelActive, useTravel } from '../ui/travel';
import { TravelLines } from '../ui/TravelLines';
import { TravelSetup } from './TravelSetup';
import '../styles/map.css';

interface Pt {
  id: string;
  lat: number;
  lng: number;
  type: 'home' | 'place';
  listing?: TrackedListing;
  color?: TagColor;
  label: string;
}

/**
 * The homes in the book on Kartverket's map, one dot per home in the colour
 * of its first tag, with the user's saved places for travel time.
 */
export function MapView({ book, settings, kind }: { book: Map<string, TrackedListing>; settings: Settings; kind: ListingKind }) {
  const [showStruck, setShowStruck] = useState(false);
  const [open, setOpen] = useState<string>();

  const all = useMemo(() => [...book.values()].filter((l) => l.kind === kind && (!l.facts.status || l.facts.status === 'active')), [book, kind]);
  const shown = all.filter((l) => showStruck || !l.rejected);
  const placed = shown.filter((l) => hasCoord(l.facts));
  const unplaced = shown.length - placed.length;
  const struckCount = all.filter((l) => l.rejected).length;

  // Travel time shows on the card of the home the user opens, so only that
  // home is asked for, not every pin on the map.
  const openFacts = open ? book.get(open)?.facts : undefined;
  const travel = useTravel(openFacts ? [openFacts] : []);
  const places = travelActive(travel) ? travel.state.places : [];

  /** A home takes the colour of its first tag that still exists. */
  const colourTag = (l: TrackedListing) => settings.tags.find((tg) => tg.id === l.tags.find((id) => settings.tags.some((x) => x.id === id)));
  const homePts: Pt[] = placed.map((l) => ({
    id: l.id,
    lat: l.facts.lat!,
    lng: l.facts.lng!,
    type: 'home',
    listing: l,
    color: colourTag(l)?.color,
    label: l.facts.address || l.facts.title || l.id,
  }));
  const placePts: Pt[] = places.map((p) => ({ id: `place-${p.id}`, lat: p.lat, lng: p.lng, type: 'place', label: p.label || p.address }));
  // Ruled-out homes sit underneath, so a live home is never hidden by one.
  const points = [...placePts, ...homePts.filter((p) => p.listing!.rejected), ...homePts.filter((p) => !p.listing!.rejected)];
  const fitKey = `${kind}:${homePts.length}:${showStruck}`;

  const usedTags = settings.tags.filter((tg) => placed.some((l) => !l.rejected && colourTag(l) === tg));
  const untagged = placed.some((l) => !l.rejected && !colourTag(l));

  const openListing = open ? book.get(open) : undefined;

  return (
    <section class="bb-mapview">
      <div class="bb-map-wrap">
        <SlippyMap
          points={points}
          fitPoints={homePts.length ? homePts : placePts}
          fitKey={fitKey}
          onBackgroundClick={() => setOpen(undefined)}
          renderPoint={(p) =>
            p.type === 'place' ? (
              <span class="bb-map-place" data-bb-tip={places.find((x) => `place-${x.id}` === p.id)?.address}>
                <span class="bb-map-place-sq" aria-hidden="true" />
                <span class="bb-map-place-label">{p.label}</span>
              </span>
            ) : (
              <button
                type="button"
                class="bb-map-dot"
                data-color={p.color}
                data-struck={p.listing!.rejected ? 'true' : undefined}
                aria-pressed={open === p.id}
                aria-label={p.label}
                data-bb-tip={p.label}
                onClick={() => setOpen(open === p.id ? undefined : p.id)}
              />
            )
          }
          overlay={openListing ? { id: openListing.id, node: <HomeCard l={openListing} settings={settings} travel={travel} onClose={() => setOpen(undefined)} /> } : undefined}
        />
        {homePts.length === 0 && <p class="bb-map-empty">{t('mapEmpty')}</p>}
      </div>

      <div class="bb-map-legend">
        <ul class="bb-map-keys">
          {usedTags.map((tg) => (
            <li key={tg.id}>
              <span class="bb-map-key-dot" data-color={tg.color} aria-hidden="true" />
              {tagLabel(tg)}
            </li>
          ))}
          {untagged && usedTags.length > 0 && (
            <li>
              <span class="bb-map-key-dot" aria-hidden="true" />
              {t('mapUntagged')}
            </li>
          )}
          {showStruck && struckCount > 0 && (
            <li>
              <span class="bb-map-key-dot" data-struck="true" aria-hidden="true" />
              {t('struckOut')}
            </li>
          )}
          {placePts.length > 0 && (
            <li>
              <span class="bb-map-place-sq" aria-hidden="true" />
              {t('mapYourPlace')}
            </li>
          )}
        </ul>
        {struckCount > 0 && (
          <label class="bb-check">
            <input type="checkbox" checked={showStruck} onChange={(e) => setShowStruck((e.target as HTMLInputElement).checked)} />
            {t('mapShowRuledOut')}
          </label>
        )}
      </div>
      {unplaced > 0 && <p class="bb-small bb-muted bb-map-unplaced">{tn('mapNoPositionOne', 'mapNoPosition', unplaced)}</p>}

      <TravelSetup />
    </section>
  );
}

function HomeCard({ l, settings, travel, onClose }: { l: TrackedListing; settings: Settings; travel: ReturnType<typeof useTravel>; onClose: () => void }) {
  const f = l.facts;
  const cost = monthlyCost(l.kind, f, l.overrides, settings);
  const place = placeLine(f.localArea, f.city);
  return (
    <div class="bb-map-card" role="dialog" aria-label={f.address || f.title || l.id} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <button type="button" class="bb-icon-btn bb-map-card-x" aria-label={t('mapCloseCard')} data-bb-tip={t('mapCloseCard')} onClick={onClose}>
        <X />
      </button>
      <a class={`bb-map-card-addr bb-serif${l.rejected ? ' bb-struck' : ''}`} href={listingUrl(l.id, l.url)} target="_blank" rel="noopener">
        {f.address || f.title || l.id}
        <ExternalLink aria-hidden="true" />
      </a>
      {place && <p class="bb-home-place">{place}</p>}
      {!cost.incomplete && (
        <p class="bb-map-card-cost">
          <span class="bb-serif bb-num">{kr(cost.monthly, { round: 10 })}</span> <span class="bb-muted">{t('perMonthWord')}</span>
        </p>
      )}
      {l.tags.length > 0 && <TagMarks ids={l.tags} tags={settings.tags} />}
      <TravelLines home={f} travel={travel} />
    </div>
  );
}
