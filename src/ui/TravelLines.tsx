import { TramFront } from 'lucide-preact';
import { lookup, type LatLng } from '../lib/travel';
import { travelActive, travelLines, type TravelView } from './travel';

/** "34 min til jobb" under a home, one line per saved place. */
export function TravelLines({ home, travel, class: cls }: { home: Partial<LatLng> | undefined; travel: TravelView | undefined; class?: string }) {
  if (!travelActive(travel) || home?.lat == null || home?.lng == null) return null;
  const lines = travelLines(lookup(home as LatLng, travel.state.places, travel.cache));
  return (
    <ul class={`bb-travel${cls ? ` ${cls}` : ''}`}>
      {lines.map((l, i) => (
        <li key={i} class={l.pending ? 'is-pending' : l.none ? 'is-none' : undefined} aria-busy={l.pending || undefined}>
          <TramFront aria-hidden="true" />
          <span>{l.text}</span>
        </li>
      ))}
    </ul>
  );
}
