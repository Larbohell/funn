import { describe, expect, it } from 'vitest';
import { newListing } from '../src/lib/store';
import { diffFacts, mergeFacts, priceTrend } from '../src/lib/tracking';
import { viewingIcs, nextViewing } from '../src/ui/calendar';

const base = () => newListing({ id: '1', kind: 'buy', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=1', facts: { askingPrice: 4_000_000, status: 'active' } }, 0);

describe('tracking', () => {
  it('records price changes and ignores missing values', () => {
    expect(diffFacts({ askingPrice: 1 }, {}, 0)).toEqual([]);
    expect(diffFacts({ askingPrice: 1 }, { askingPrice: 2 }, 5)).toEqual([{ at: 5, field: 'askingPrice', from: 1, to: 2 }]);
  });
  it('merges partial card facts without clearing what the listing page told us', () => {
    const l = mergeFacts({ ...base(), facts: { askingPrice: 4_000_000, constructionYear: 1990 } }, { askingPrice: 3_900_000 }, 10, false);
    expect(l.facts).toMatchObject({ askingPrice: 3_900_000, constructionYear: 1990 });
    expect(l.checkedAt).toBeUndefined();
    expect(priceTrend(l)).toMatchObject({ from: 4_000_000, to: 3_900_000 });
  });
  it('marks a full read as checked and notices a sale', () => {
    const l = mergeFacts(base(), { askingPrice: 4_000_000, status: 'sold' }, 20, true);
    expect(l.checkedAt).toBe(20);
    expect(l.changes).toEqual([{ at: 20, field: 'status', from: 'active', to: 'sold' }]);
  });
});

describe('calendar', () => {
  it('builds a valid single-event calendar file', () => {
    const ics = viewingIcs({ id: '1', start: '2026-11-25T16:00:00Z', end: '2026-11-25T17:00:00Z', title: 'Visning: Eksempelveien 12', location: 'Eksempelveien 12, 1234 Tenkestad', url: 'https://www.finn.no/x' });
    expect(ics).toContain('DTSTART:20261125T160000Z');
    expect(ics).toContain('DTEND:20261125T170000Z');
    expect(ics).toContain('LOCATION:Eksempelveien 12\\, 1234 Tenkestad');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });
  it('picks the next upcoming viewing', () => {
    const now = Date.parse('2026-11-20T00:00:00Z');
    expect(nextViewing([{ start: '2026-11-19T10:00:00Z' }, { start: '2026-11-28T10:00:00Z' }, { start: '2026-11-25T10:00:00Z' }], now)?.start).toBe('2026-11-25T10:00:00Z');
  });
});
