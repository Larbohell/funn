/**
 * Putting viewings in a calendar: an .ics file that any calendar app opens,
 * or a link that opens the event in Google Calendar or Outlook on the web.
 * Nothing is sent anywhere by us; a web calendar link only opens a new tab
 * when the user clicks it.
 */
import { t } from '../lib/i18n';
import type { CalendarLink, ListingFacts, Viewing } from '../lib/types';
import { upcoming, viewingEnd } from '../lib/viewings';

export interface CalEvent {
  /** finnkode, for a stable UID: adding the same viewing twice updates it. */
  id: string;
  start: string;
  end?: string;
  title: string;
  location?: string;
  url: string;
  note?: string;
}

const stamp = (iso: string | number) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * RFC 5545 text escaping. Line breaks of any kind become an escaped newline,
 * so a note can't start a new property; other control characters (not
 * allowed in iCalendar text) are dropped.
 */
const escape = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/[,;]/g, (m) => `\\${m}`)
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, '\\n');

/** RFC 5545 line folding: no line longer than 75 octets. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const endOf = (e: CalEvent) => viewingEnd({ start: e.start, end: e.end });

function vevent(e: CalEvent, now: number): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:viewing-${e.id}-${stamp(e.start)}@boligbok`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(endOf(e))}`,
    `SUMMARY:${escape(e.title)}`,
    e.location ? `LOCATION:${escape(e.location)}` : '',
    // eslint-disable-next-line no-control-regex
    `URL:${e.url.replace(/[\u0000-\u001f\u007f]/g, '')}`,
    `DESCRIPTION:${escape([e.url, e.note].filter(Boolean).join('\n\n'))}`,
    'END:VEVENT',
  ].filter(Boolean);
}

/** One calendar file holding every event given. */
export function eventsIcs(events: CalEvent[], now = Date.now()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Boligbok//Viewing//NB', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events.flatMap((e) => vevent(e, now)), 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Kept for callers that build one event at a time. */
export const viewingIcs = (e: CalEvent) => eventsIcs([e]);

/**
 * A web calendar link puts the event in the URL, which Google or Microsoft
 * receive (and may log) the moment the tab opens, even if the user never
 * saves it. So it carries only what Finn shows anyway: title, time, address
 * and the listing link. The user's private note stays out; it goes only
 * into a downloaded .ics file, which stays on the computer.
 */
const details = (e: CalEvent) => e.url;

/** A link that opens the event, filled in, in a web calendar. */
export function webCalendarUrl(kind: Exclude<CalendarLink, 'ics'>, e: CalEvent): string {
  const end = new Date(endOf(e)).toISOString();
  const start = new Date(e.start).toISOString();
  if (kind === 'google') {
    const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(start)}/${stamp(end)}`, details: details(e), ctz: 'Europe/Oslo' });
    if (e.location) q.set('location', e.location);
    return `https://calendar.google.com/calendar/render?${q}`;
  }
  const host = kind === 'office' ? 'outlook.office.com' : 'outlook.live.com';
  const q = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: e.title, startdt: start, enddt: end, body: details(e) });
  if (e.location) q.set('location', e.location);
  return `https://${host}/calendar/0/action/compose?${q}`;
}

/**
 * Saves the file. `near` is the clicked button: on a Finn page the helper link
 * goes inside our own (closed) shadow root next to it, never into Finn's
 * document, where Finn's scripts could see the file's address and read the
 * user's note from it.
 */
export function downloadIcs(filename: string, ics: string, near?: Element) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  const root = near?.getRootNode();
  const inFinnPage = !location.protocol.endsWith('-extension:');
  if (root && root.nodeType === Node.DOCUMENT_FRAGMENT_NODE) root.appendChild(a);
  else if (!inFinnPage) document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The calendar event for one viewing of a home. */
export function viewingEvent(l: { id: string; url: string; facts: ListingFacts; note?: string }, v: Viewing): CalEvent {
  const f = l.facts;
  const place = f.postalCode ? `${f.postalCode} ${f.city ?? ''}`.trim() : f.city;
  return {
    id: l.id,
    start: v.start,
    end: v.end,
    title: `${t('viewing')}: ${f.address || f.title || l.id}`,
    location: [f.address, place].filter(Boolean).join(', ') || undefined,
    url: l.url,
    note: l.note?.trim() || undefined,
  };
}

/** The next viewing that hasn't ended yet. */
export function nextViewing<T extends Viewing>(viewings: T[] | undefined, now = Date.now()): T | undefined {
  return upcoming(viewings, now)[0] as T | undefined;
}
