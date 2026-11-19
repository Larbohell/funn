/** Builds a one-event .ics file so a viewing can go into any calendar app. */

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** RFC 5545 text escaping. Line breaks of any kind become an escaped newline, so a note can't start a new property. */
const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/[,;]/g, (m) => `\\${m}`)
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, '\\n');

export function viewingIcs(opts: { id: string; start: string; end?: string; title: string; location?: string; url: string; note?: string }): string {
  const end = opts.end ?? new Date(new Date(opts.start).getTime() + 60 * 60 * 1000).toISOString();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Boligbok//Viewing//NB',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:viewing-${opts.id}-${stamp(opts.start)}@boligbok`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(opts.start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(opts.title)}`,
    opts.location ? `LOCATION:${escape(opts.location)}` : '',
    `URL:${opts.url.replace(/[\r\n]/g, '')}`,
    `DESCRIPTION:${escape([opts.url, opts.note].filter(Boolean).join('\n\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.join('\r\n');
}

export function downloadIcs(filename: string, ics: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The next viewing that hasn't started yet. */
export function nextViewing<T extends { start: string }>(viewings: T[] | undefined, now = Date.now()): T | undefined {
  return viewings?.filter((v) => new Date(v.start).getTime() > now).sort((a, b) => a.start.localeCompare(b.start))[0];
}
