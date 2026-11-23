/**
 * The viewing view inside Homes: the same table, grouped by viewing day under
 * a date heading ("I morgen · lørdag 22. november"), the time first and
 * large, a countdown on the day, clashes and tight gaps pointed out, and one
 * file to put every viewing in the calendar.
 */
import { Clock, Download, TriangleAlert } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { dateFormat, tag, weekdayTime } from '../lib/format';
import { t, tn } from '../lib/i18n';
import type { Settings, TrackedListing } from '../lib/types';
import { countdown, osloDay, relativeDay, type PlanItem } from '../lib/viewings';
import * as act from '../ui/actions';
import { downloadIcs, eventsIcs, viewingEvent } from '../ui/calendar';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import type { ToastState } from '../ui/components';

/** "lørdag 22. november", the Norwegian date of a plan day. */
export function absoluteDay(day: string): string {
  // Noon UTC on that date is the same date in Norway, summer or winter.
  return dateFormat(tag(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Oslo',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** "I dag", "I morgen", "Om tre dager", "Om to uker". */
export function relativeDayLabel(day: string, now: number): string {
  const r = relativeDay(day, now);
  if (r.unit === 'yesterday') return t('relYesterday');
  if (r.unit === 'today') return t('relToday');
  if (r.unit === 'tomorrow') return t('relTomorrow');
  return r.unit === 'days' ? t('relDays', { n: r.n }) : t('relWeeks', { n: r.n });
}

function countdownLabel(it: PlanItem, now: number): string | undefined {
  const c = countdown(it.startMs, it.endMs, now);
  if (!c) return undefined;
  if (c.unit === 'now') return t('untilNow');
  if (c.unit === 'min') return t('untilMin', { n: c.n });
  return c.n === 1 ? t('untilHourOne') : t('untilHours', { n: c.n });
}

const clock = (ms: number) =>
  dateFormat(tag(), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Oslo',
  }).format(new Date(ms));

const homeName = (l: TrackedListing) => l.facts.address || l.facts.title || l.id;

/** "A, B og 2 til": at most two names, then a count. */
const names = (ls: TrackedListing[]) =>
  ls.length <= 2 ? ls.map(homeName).join(', ') : `${ls.slice(0, 2).map(homeName).join(', ')} ${t('andMore', { n: ls.length - 2 })}`;

/** The clock, ticking every half minute while the viewing view is open. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

/** Days in plan order, for one table body each. */
export function byDay(items: PlanItem[]): [string, PlanItem[]][] {
  const days = new Map<string, PlanItem[]>();
  for (const it of items) {
    const d = osloDay(it.startMs);
    if (!days.has(d)) days.set(d, []);
    days.get(d)!.push(it);
  }
  return [...days];
}

/** Download every viewing shown as one calendar file. */
export function PlanExport({ items, book, onToast }: { items: PlanItem[]; book: Map<string, TrackedListing>; onToast: (t: ToastState) => void }) {
  if (items.length < 2) return null;
  const exportAll = async () => {
    downloadIcs('visninger.ics', eventsIcs(items.map((it) => viewingEvent(it.listing, it.viewing))));
    const byListing = new Map<string, string[]>();
    for (const it of items) byListing.set(it.listing.id, [...(byListing.get(it.listing.id) ?? []), it.viewing.start]);
    for (const [id, starts] of byListing) {
      const l = book.get(id);
      if (l) await act.markInCalendar(act.ctxOf(l), starts);
    }
    onToast({ message: addedMessage('ics', items.length) });
  };
  const two = items.length === 2;
  return (
    <div class="bb-plan-export">
      <button type="button" class="bb-btn bb-btn--quiet" onClick={exportAll} data-bb-plan="export-all">
        <Download aria-hidden="true" />
        {two ? t('planExportBoth') : t('planExportAll')}
      </button>
      <p class="bb-small bb-muted">{two ? t('planExportHintTwo') : t('planExportHint', { n: items.length })}</p>
    </div>
  );
}

/** A day's heading row: relative day large, the date beside it, clashes on the right. */
export function DayHead({ day, items, now, cols }: { day: string; items: PlanItem[]; now: number; cols: number }) {
  const clashing = items.filter((it) => it.clashes.length).length;
  const rel = relativeDayLabel(day, now);
  return (
    <tr class="bb-day-row">
      <th scope="colgroup" colSpan={cols}>
        <div class="bb-plan-date">
          <span class="bb-plan-day-name">
            <span class="bb-serif">{rel}</span>
            <span class="bb-plan-abs">{absoluteDay(day)}</span>
          </span>
          {clashing > 1 && (
            <span class="bb-plan-clash-count">
              <TriangleAlert aria-hidden="true" />
              {t('planClashCount', { n: clashing })}
            </span>
          )}
        </div>
      </th>
    </tr>
  );
}

/** The time cell: start large, end small (dotted when guessed), countdown, calendar. */
export function TimeCell({ it, now, settings, onToast }: { it: PlanItem; now: number; settings: Settings; onToast: (t: ToastState) => void }) {
  const l = it.listing;
  const left = countdownLabel(it, now);
  return (
    <td class="bb-time-col">
      <div class="bb-time-wrap">
        <div>
          <div class="bb-plan-time bb-num">
            <span>{clock(it.startMs)}</span>
            <span class={`bb-plan-until${it.endGuessed ? ' is-guess' : ''}`} data-bb-tip={it.endGuessed ? t('planEndGuessed') : undefined}>
              {'–'}
              {clock(it.endMs)}
            </span>
          </div>
          {left && <span class={`bb-countdown${left === t('untilNow') ? ' is-now' : ''}`}>{left}</span>}
        </div>
        <CalendarAction
          icon
          ctx={act.ctxOf(l)}
          viewing={it.viewing}
          link={settings.calendarLink}
          asked={settings.calendarAsked}
          note={l.note}
          inCalendar={it.inCalendar}
          onAdded={(how) => onToast({ message: addedMessage(how) })}
        />
      </div>
    </td>
  );
}

/** Clash and tight-gap notes under the home's name. */
export function PlanNotes({ it }: { it: PlanItem }) {
  return (
    <>
      {it.clashes.length > 0 && (
        <span class="bb-plan-note bb-plan-note--clash">
          <TriangleAlert aria-hidden="true" />
          {t('planClash', { home: names(it.clashes) })}
        </span>
      )}
      {it.tightWith && (
        <span class="bb-plan-note">
          <Clock aria-hidden="true" />
          {it.tightGapMin
            ? t('planTight', {
                n: it.tightGapMin,
                home: homeName(it.tightWith),
              })
            : t('planBackToBack', { home: homeName(it.tightWith) })}
        </span>
      )}
    </>
  );
}

export function PlanEmpty({ filtered }: { filtered?: boolean }) {
  if (filtered) return <p class="bb-none">{t('planNoneFiltered')}</p>;
  return (
    <div class="bb-empty bb-plan-empty">
      <h3 class="bb-serif">{t('planEmptyTitle')}</h3>
      <p>{t('planEmptyBody')}</p>
    </div>
  );
}

export const noViewingLine = (n: number) => tn('planNoViewingOne', 'planNoViewing', n);

/** The list's viewing cell: "I dag 11:20", "I morgen 14:00", else the date with "om tre dager" under it. */
export function ViewingWhen({ start, now = Date.now() }: { start: string; now?: number }) {
  const ms = new Date(start).getTime();
  const r = relativeDay(osloDay(ms), now);
  if (r.unit === 'yesterday' || r.unit === 'today' || r.unit === 'tomorrow')
    return (
      <span>
        <strong class="bb-when-rel">{t(r.unit === 'yesterday' ? 'relYesterday' : r.unit === 'today' ? 'relToday' : 'relTomorrow')}</strong> {clock(ms)}
      </span>
    );
  return (
    <span class="bb-when">
      <span>{weekdayTime(start)}</span>
      <span class="bb-small bb-muted">{relativeDayLabel(osloDay(ms), now).toLocaleLowerCase()}</span>
    </span>
  );
}
