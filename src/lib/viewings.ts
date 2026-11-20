/**
 * Viewing times: reading Finn's short card text, Norwegian time, and the
 * plan of upcoming viewings across the book (grouped by day, with clashes).
 *
 * Finn prints viewings on search cards as "Visning - 22. nov. kl. 13:30",
 * without a year and in Norwegian time. Everything here works in
 * Europe/Oslo, wherever the computer's clock is set.
 */
import type { TrackedListing, Viewing } from './types';

const TZ = 'Europe/Oslo';

/** Without an end time, a viewing is taken to last an hour. */
export const DEFAULT_VIEWING_MS = 60 * 60 * 1000;

interface Parts {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
}

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** Wall-clock date and time in Norway at the given instant. */
export function osloParts(ms: number): Parts & { s: number } {
  const p: Record<string, number> = {};
  for (const x of partsFmt.formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, min: p.minute, s: p.second };
}

function offsetMs(ms: number): number {
  const p = osloParts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000;
}

/** The instant a Norwegian wall-clock time happens (summer time aware). */
export function osloToUtc(y: number, m: number, d: number, h: number, min: number): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let at = guess - offsetMs(guess);
  const second = offsetMs(at);
  if (guess - second !== at) at = guess - second;
  return new Date(at);
}

/** "2026-11-22": the Norwegian calendar day of an instant, for grouping. */
export function osloDay(iso: string | number): string {
  const p = osloParts(typeof iso === 'number' ? iso : new Date(iso).getTime());
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, mars: 3, apr: 4, mai: 5, may: 5, jun: 6, juni: 6, jul: 7, juli: 7, aug: 8,
  sep: 9, sept: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

function month(word: string): number | undefined {
  const w = word.toLowerCase();
  return MONTHS[w] ?? MONTHS[w.slice(0, 3)];
}

/**
 * Reads a viewing from Finn's text, e.g. "Visning - 22. nov. kl. 13:30" or
 * "Visning - 25. nov.  kl 17:00 - 18:00". Finn leaves out the year, so the
 * date is placed on its next occurrence: today or later this year, else next
 * year (a card in December saying "3. jan." means January next year).
 */
export function parseViewingText(text: string, now = Date.now()): Viewing | undefined {
  const s = text.replace(/[\s  ]+/g, ' ').trim();
  const today = osloParts(now);
  const time = String.raw`(?:kl\.?\s*)?(\d{1,2})[:.](\d{2})(?:\s*[-–]\s*(\d{1,2})[:.](\d{2}))?`;

  let y: number;
  let m: number;
  let d: number;
  let match: RegExpMatchArray | null;
  if ((match = s.match(new RegExp(String.raw`(\d{1,2})\.?\s*([a-zæøå]{3,9})\.?,?\s*(?:(\d{4})\s*)?` + time, 'i')))) {
    const mo = month(match[2]);
    if (!mo) return undefined;
    d = Number(match[1]);
    m = mo;
    y = match[3] ? Number(match[3]) : today.y;
    if (!match[3] && (m < today.m || (m === today.m && d < today.d))) y++;
    match = [match[0], ...match.slice(4)] as RegExpMatchArray;
  } else if ((match = s.match(new RegExp(String.raw`\b(i dag|i morgen|today|tomorrow)\b,?\s*` + time, 'i')))) {
    const plus = /morgen|tomorrow/i.test(match[1]) ? 1 : 0;
    const day = new Date(Date.UTC(today.y, today.m - 1, today.d + plus));
    y = day.getUTCFullYear();
    m = day.getUTCMonth() + 1;
    d = day.getUTCDate();
    match = [match[0], ...match.slice(2)] as RegExpMatchArray;
  } else return undefined;

  const [, h, min, h2, min2] = match.map(Number);
  if (d < 1 || d > 31 || h > 23 || min > 59) return undefined;
  const start = osloToUtc(y, m, d, h, min);
  // A date that doesn't exist (31. nov.) rolls over: refuse it.
  if (osloParts(start.getTime()).d !== d) return undefined;
  const out: Viewing = { start: start.toISOString() };
  if (match[3] != null && h2 <= 23 && min2 <= 59) {
    let end = osloToUtc(y, m, d, h2, min2);
    if (end <= start) end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    out.end = end.toISOString();
  }
  return out;
}

/** End of a viewing, an hour after the start when Finn doesn't say. */
export function viewingEnd(v: Viewing): number {
  const start = new Date(v.start).getTime();
  const end = v.end ? new Date(v.end).getTime() : NaN;
  return Number.isFinite(end) && end > start ? end : start + DEFAULT_VIEWING_MS;
}

/** Viewings that haven't ended yet, soonest first. */
export function upcoming(viewings: Viewing[] | undefined, now = Date.now()): Viewing[] {
  return (viewings ?? []).filter((v) => viewingEnd(v) > now).sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Merges fresh viewings into what we knew. Known end times are kept when the
 * fresh facts only carry starts (search cards know when a viewing starts; the
 * listing page also knows when it ends). With `union`, used for partial facts
 * such as a search card that shows only the first viewing, viewings we knew
 * about stay; the full listing page (union off) is the one that can drop them.
 */
export function mergeViewings(next: Viewing[] | undefined, prev: Viewing[] | undefined, union = false, now = Date.now()): Viewing[] | undefined {
  if (!next || !prev) return next ?? (union ? prev : undefined);
  const key = (v: Viewing) => new Date(v.start).getTime();
  const ends = new Map(prev.filter((v) => v.end).map((v) => [key(v), v.end!]));
  const out = next.map((v) => (v.end || !ends.has(key(v)) ? v : { ...v, end: ends.get(key(v)) }));
  if (union) {
    const have = new Set(out.map(key));
    for (const v of prev) if (!have.has(key(v)) && viewingEnd(v) > now) out.push(v);
    out.sort((a, b) => key(a) - key(b));
  }
  return out;
}

/** Gaps shorter than this between two viewings are pointed out. */
export const TIGHT_GAP_MS = 30 * 60 * 1000;

export interface PlanItem {
  listing: TrackedListing;
  viewing: Viewing;
  startMs: number;
  endMs: number;
  /** The end time is our guess (Finn only gave the start). */
  endGuessed: boolean;
  /** Other homes whose viewing overlaps this one. */
  clashes: TrackedListing[];
  /** Minutes to the next viewing that day, when it's tight but not a clash. */
  tightGapMin?: number;
  tightWith?: TrackedListing;
  /** The user has added this viewing to their calendar from the app. */
  inCalendar: boolean;
}

export interface PlanDay {
  /** "2026-11-22", Norwegian date. */
  day: string;
  items: PlanItem[];
}

/** Has the user added this viewing to their calendar? */
export function isInCalendar(l: TrackedListing, v: Viewing): boolean {
  const at = new Date(v.start).getTime();
  return !!l.calendar?.some((s) => new Date(s).getTime() === at);
}

/**
 * Upcoming viewings for the homes in the book, grouped by Norwegian day.
 * Homes the user has ruled out, and sold or rented ones, are left out.
 */
export function viewingPlan(listings: Iterable<TrackedListing>, now = Date.now(), withinDays = 60): PlanDay[] {
  const until = now + withinDays * 24 * 60 * 60 * 1000;
  const items: PlanItem[] = [];
  for (const l of listings) {
    if (l.rejected || (l.facts.status && l.facts.status !== 'active')) continue;
    const seen = new Set<number>();
    for (const v of upcoming(l.facts.viewings, now)) {
      const startMs = new Date(v.start).getTime();
      if (!Number.isFinite(startMs) || startMs > until || seen.has(startMs)) continue;
      seen.add(startMs);
      const endMs = viewingEnd(v);
      items.push({ listing: l, viewing: v, startMs, endMs, endGuessed: !v.end, clashes: [], inCalendar: isInCalendar(l, v) });
    }
  }
  items.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs || a.listing.id.localeCompare(b.listing.id));

  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    for (let j = i + 1; j < items.length && items[j].startMs < a.endMs; j++) {
      const b = items[j];
      if (b.listing.id === a.listing.id) continue;
      a.clashes.push(b.listing);
      b.clashes.push(a.listing);
    }
  }
  const days = new Map<string, PlanItem[]>();
  for (const it of items) {
    const day = osloDay(it.startMs);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(it);
  }
  for (const list of days.values()) {
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      if (a.clashes.length) continue;
      const b = list.slice(i + 1).find((x) => x.listing.id !== a.listing.id);
      if (!b || b.clashes.includes(a.listing)) continue;
      const gap = b.startMs - a.endMs;
      if (gap >= 0 && gap < TIGHT_GAP_MS) {
        a.tightGapMin = Math.round(gap / 60000);
        a.tightWith = b.listing;
      }
    }
  }
  return [...days].map(([day, list]) => ({ day, items: list }));
}

/** Whole days from one Norwegian date ("2026-11-20") to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export type RelativeDay = { unit: 'yesterday' } | { unit: 'today' } | { unit: 'tomorrow' } | { unit: 'days'; n: number } | { unit: 'weeks'; n: number };

/**
 * How far away a Norwegian date is, the way people say it: today, tomorrow,
 * in three days, in two weeks (from fourteen days on).
 */
export function relativeDay(day: string, now = Date.now()): RelativeDay {
  const n = daysBetween(osloDay(now), day);
  // A viewing that began before midnight and is still on.
  if (n < 0) return { unit: 'yesterday' };
  if (n === 0) return { unit: 'today' };
  if (n === 1) return { unit: 'tomorrow' };
  if (n < 14) return { unit: 'days', n };
  return { unit: 'weeks', n: Math.floor(n / 7) };
}

export type Countdown = { unit: 'now' } | { unit: 'min'; n: number } | { unit: 'hours'; n: number };

/**
 * Time left until a viewing today: "on now" (also one that began before midnight), minutes under the hour, then
 * whole hours. Nothing for viewings on another day (their date says it).
 */
export function countdown(startMs: number, endMs: number, now = Date.now()): Countdown | undefined {
  if (endMs <= now) return undefined;
  if (startMs <= now) return { unit: 'now' };
  if (osloDay(startMs) !== osloDay(now)) return undefined;
  const min = Math.ceil((startMs - now) / 60_000);
  if (min < 60) return { unit: 'min', n: min };
  return { unit: 'hours', n: Math.round(min / 60) };
}

/**
 * The home whose viewing you planned (put in your calendar) clashes with this
 * card's viewings. Only when every upcoming viewing of the card clashes, so
 * a home with another time that works is not marked.
 */
/**
 * Storage key the background keeps with the homes that have a viewing in the
 * user's calendar (see background.ts), so a search page can check for clashes
 * by reading those few homes, never the whole book.
 */
export const PLANNED_KEY = 'plannedIds';

export function plannedIds(book: Iterable<TrackedListing>): string[] {
  const out: string[] = [];
  for (const l of book) if (!l.rejected && l.calendar?.length) out.push(l.id);
  return out.sort();
}

export function viewingClash(
  viewings: Viewing[] | undefined,
  book: Iterable<TrackedListing>,
  selfId: string,
  now = Date.now(),
): TrackedListing | undefined {
  const mine = upcoming(viewings, now);
  if (!mine.length) return undefined;
  const planned: { l: TrackedListing; start: number; end: number }[] = [];
  for (const l of book) {
    if (l.id === selfId || l.rejected || !l.calendar?.length) continue;
    for (const v of upcoming(l.facts.viewings, now)) {
      if (isInCalendar(l, v)) planned.push({ l, start: new Date(v.start).getTime(), end: viewingEnd(v) });
    }
  }
  if (!planned.length) return undefined;
  let first: TrackedListing | undefined;
  for (const v of mine) {
    const start = new Date(v.start).getTime();
    const end = viewingEnd(v);
    const hit = planned.find((p) => p.start < end && start < p.end);
    if (!hit) return undefined;
    first ??= hit.l;
  }
  return first;
}
