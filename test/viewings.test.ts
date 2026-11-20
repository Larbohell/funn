import { describe, expect, it } from 'vitest';
import { mergeViewings, osloDay, osloToUtc, parseViewingText, upcoming, viewingPlan } from '../src/lib/viewings';
import { eventsIcs, webCalendarUrl, viewingEvent } from '../src/ui/calendar';
import type { TrackedListing } from '../src/lib/types';

const at = (iso: string) => new Date(iso).getTime();

describe('osloToUtc', () => {
  it('handles winter and summer time', () => {
    expect(osloToUtc(2026, 11, 22, 13, 30).toISOString()).toBe('2026-11-22T12:30:00.000Z');
    expect(osloToUtc(2026, 6, 1, 13, 30).toISOString()).toBe('2026-06-01T11:30:00.000Z');
    // The night clocks go back (25 Oct 2026): 01:30 is still summer time.
    expect(osloToUtc(2026, 10, 25, 1, 30).toISOString()).toBe('2026-10-24T23:30:00.000Z');
    expect(osloToUtc(2026, 10, 25, 4, 0).toISOString()).toBe('2026-10-25T03:00:00.000Z');
  });
  it('groups by Norwegian day, not UTC', () => {
    expect(osloDay('2026-11-21T23:30:00Z')).toBe('2026-11-22');
  });
});

describe('parseViewingText', () => {
  const now = at('2026-11-19T22:00:00Z'); // 19 Nov, 23:00 in Oslo
  it('reads the card text Finn shows', () => {
    expect(parseViewingText('Visning - 22. nov. kl. 13:30', now)).toEqual({ start: '2026-11-22T12:30:00.000Z' });
  });
  it('reads a time range with odd spacing and no dot after kl', () => {
    expect(parseViewingText('Visning - 25. nov.  kl 17:00 - 18:00', now)).toEqual({
      start: '2026-11-25T16:00:00.000Z',
      end: '2026-11-25T17:00:00.000Z',
    });
  });
  it('puts a date earlier in the year in next year', () => {
    expect(parseViewingText('Visning - 3. jan. kl. 12:00', now)?.start).toBe('2027-01-03T11:00:00.000Z');
    expect(parseViewingText('Visning - 2. mai kl. 12:00', now)?.start).toBe('2027-05-02T10:00:00.000Z');
  });
  it('keeps today in this year even after the viewing started', () => {
    expect(parseViewingText('Visning - 19. nov. kl. 12:00', now)?.start).toBe('2026-11-19T11:00:00.000Z');
  });
  it('reads "i dag" and "i morgen"', () => {
    expect(parseViewingText('Visning i morgen kl. 18:00', now)?.start).toBe('2026-11-20T17:00:00.000Z');
    expect(parseViewingText('Visning i dag kl 10.30', now)?.start).toBe('2026-11-19T09:30:00.000Z');
  });
  it('reads full month names and weekdays', () => {
    expect(parseViewingText('Visning søndag 6. desember kl. 14:00', now)?.start).toBe('2026-12-06T13:00:00.000Z');
  });
  it('refuses what it cannot read', () => {
    expect(parseViewingText('Visning etter avtale', now)).toBeUndefined();
    expect(parseViewingText('Visning - 31. nov. kl. 12:00', now)).toBeUndefined();
    expect(parseViewingText('Visning - 12. foo kl. 12:00', now)).toBeUndefined();
  });
});

describe('mergeViewings', () => {
  const page = [
    { start: '2026-11-22T12:30:00.000Z', end: '2026-11-22T13:30:00.000Z' },
    { start: '2026-11-29T12:30:00.000Z', end: '2026-11-29T13:30:00.000Z' },
  ];
  it('keeps end times a card does not know', () => {
    expect(mergeViewings([{ start: '2026-11-22T12:30:00Z' }], page)?.[0].end).toBe(page[0].end);
  });
  it('a card showing only the first viewing does not drop the second', () => {
    const now = at('2026-11-20T00:00:00Z');
    expect(mergeViewings([{ start: '2026-11-22T12:30:00.000Z' }], page, true, now)).toEqual(page);
  });
  it('the union drops viewings that are over', () => {
    const now = at('2026-11-25T00:00:00Z');
    expect(mergeViewings([{ start: '2026-11-29T12:30:00.000Z' }], page, true, now)).toEqual([page[1]]);
  });
});

const home = (id: string, viewings: { start: string; end?: string }[], extra: Partial<TrackedListing> = {}): TrackedListing => ({
  id,
  kind: 'buy',
  url: `https://www.finn.no/realestate/homes/ad.html?finnkode=${id}`,
  facts: { address: `Gate ${id}`, viewings },
  note: '',
  tags: [],
  overrides: {},
  addedAt: 0,
  updatedAt: 0,
  changes: [],
  ...extra,
});

describe('viewingPlan', () => {
  const now = at('2026-11-20T08:00:00Z');
  it('groups by day, finds clashes and tight gaps, skips ruled-out and sold homes', () => {
    const plan = viewingPlan(
      [
        home('1', [{ start: '2026-11-22T12:00:00Z', end: '2026-11-22T13:00:00Z' }]),
        home('2', [{ start: '2026-11-22T12:30:00Z' }]),
        home('3', [{ start: '2026-11-22T13:45:00Z' }]),
        home('4', [{ start: '2026-11-22T14:50:00Z' }]),
        home('5', [{ start: '2026-11-23T16:00:00Z' }], { rejected: { at: 1 } }),
        home('6', [{ start: '2026-11-23T16:00:00Z' }], { facts: { status: 'sold', viewings: [{ start: '2026-11-23T16:00:00Z' }] } }),
        home('7', [{ start: '2026-11-19T16:00:00Z' }, { start: '2026-11-24T16:00:00Z' }], { calendar: ['2026-11-24T16:00:00.000Z'] }),
      ],
      now,
    );
    expect(plan.map((d) => d.day)).toEqual(['2026-11-22', '2026-11-24']);
    const [a, b, c, d] = plan[0].items;
    expect(a.clashes.map((l) => l.id)).toEqual(['2']);
    expect(b.clashes.map((l) => l.id)).toEqual(['1']);
    // Home 2 has no end time: an hour is assumed (12:30-13:30), 15 min before home 3.
    expect(b.endGuessed).toBe(true);
    expect(b.tightGapMin).toBeUndefined(); // already flagged as a clash
    expect(c.clashes).toEqual([]);
    expect(c.tightGapMin).toBe(5);
    expect(c.tightWith?.id).toBe('4');
    expect(d.tightWith).toBeUndefined();
    expect(plan[1].items[0].inCalendar).toBe(true);
  });
  it('upcoming() keeps a viewing that is under way', () => {
    expect(upcoming([{ start: '2026-11-20T07:30:00Z' }], now)).toHaveLength(1);
  });
});

describe('calendar output', () => {
  const l = { id: '123', url: 'https://www.finn.no/realestate/homes/ad.html?finnkode=123', facts: { address: 'Storgata 1', postalCode: '0155', city: 'Oslo' }, note: 'Ring, megler; spør om "fukt"' };
  const ev = viewingEvent(l, { start: '2026-11-22T12:30:00.000Z' });
  it('one file, many events, valid lines', () => {
    const ics = eventsIcs([ev, viewingEvent({ ...l, id: '456' }, { start: '2026-11-22T14:00:00Z', end: '2026-11-22T14:45:00Z' })], at('2026-11-20T00:00:00Z'));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART:20261122T123000Z\r\nDTEND:20261122T133000Z');
    expect(ics).toContain('DTEND:20261122T144500Z');
    expect(ics).toContain('UID:viewing-123-20261122T123000Z@boligbok');
    expect(ics).toContain('LOCATION:Storgata 1\\, 0155 Oslo');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('Google and Outlook links carry the event', () => {
    const g = new URL(webCalendarUrl('google', ev));
    expect(g.host).toBe('calendar.google.com');
    expect(g.searchParams.get('dates')).toBe('20261122T123000Z/20261122T133000Z');
    expect(g.searchParams.get('location')).toBe('Storgata 1, 0155 Oslo');
    expect(g.searchParams.get('details')).toContain('finnkode=123');
    const o = new URL(webCalendarUrl('outlook', ev));
    expect(o.host).toBe('outlook.live.com');
    expect(o.searchParams.get('startdt')).toBe('2026-11-22T12:30:00.000Z');
    expect(o.searchParams.get('enddt')).toBe('2026-11-22T13:30:00.000Z');
    expect(new URL(webCalendarUrl('office', ev)).host).toBe('outlook.office.com');
  });
  it("web calendar links leave the user's private note out; the .ics file keeps it", () => {
    for (const kind of ['google', 'outlook', 'office'] as const) {
      const href = webCalendarUrl(kind, ev);
      expect(decodeURIComponent(href)).not.toContain('megler');
      expect(href).not.toContain('megler');
    }
    expect(eventsIcs([ev]).replace(/\r\n /g, '')).toContain('Ring\\, megler\\; spør om "fukt"');
  });
  it('drops control characters from calendar text', () => {
    const ics = eventsIcs([viewingEvent({ ...l, note: 'a\u0000b\u0007c\td\u001be' }, { start: '2026-11-22T12:30:00Z' })]);
    expect(ics.replace(/\r\n /g, '')).toContain('abcde');
    // eslint-disable-next-line no-control-regex
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\u0000-\u001f\u007f]/);
  });
});

describe('relative days and countdowns', () => {
  const now = at('2026-11-20T09:00:00Z'); // 10:00 in Oslo, a Friday
  it('says today, tomorrow, days and weeks', async () => {
    const { relativeDay } = await import('../src/lib/viewings');
    expect(relativeDay('2026-11-20', now)).toEqual({ unit: 'today' });
    expect(relativeDay('2026-11-21', now)).toEqual({ unit: 'tomorrow' });
    expect(relativeDay('2026-11-23', now)).toEqual({ unit: 'days', n: 3 });
    expect(relativeDay('2026-12-03', now)).toEqual({ unit: 'days', n: 13 });
    expect(relativeDay('2026-12-04', now)).toEqual({ unit: 'weeks', n: 2 });
  });
  it('uses the Norwegian date late in the evening', async () => {
    const { relativeDay } = await import('../src/lib/viewings');
    // 23:30 UTC on the 20th is already the 21st in Oslo.
    expect(relativeDay('2026-11-21', at('2026-11-20T23:30:00Z'))).toEqual({ unit: 'today' });
    expect(relativeDay('2026-11-20', at('2026-11-20T23:30:00Z'))).toEqual({ unit: 'yesterday' });
  });
  it('counts down to a viewing today only', async () => {
    const { countdown } = await import('../src/lib/viewings');
    const h = 3_600_000;
    expect(countdown(now + 15 * 60_000, now + h, now)).toEqual({ unit: 'min', n: 15 });
    expect(countdown(now + 2.4 * h, now + 3 * h, now)).toEqual({ unit: 'hours', n: 2 });
    expect(countdown(now - 10 * 60_000, now + 20 * 60_000, now)).toEqual({ unit: 'now' });
    expect(countdown(now + 24 * h, now + 25 * h, now)).toBeUndefined();
    expect(countdown(now - 2 * h, now - h, now)).toBeUndefined();
    // Began 23:30 last night, still on at 00:10.
    const late = at('2026-11-20T23:10:00Z');
    expect(countdown(at('2026-11-20T22:30:00Z'), at('2026-11-20T23:30:00Z'), late)).toEqual({ unit: 'now' });
  });
});
