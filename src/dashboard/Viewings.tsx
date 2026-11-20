import { Clock, Download, House, KeyRound, TriangleAlert } from 'lucide-preact';
import { useMemo, useState } from 'preact/hooks';
import { monthlyCost } from '../lib/cost';
import { listingUrl } from '../lib/finn/url';
import { dateFormat, kr, placeLine, tag } from '../lib/format';
import { getLocale, t, tn } from '../lib/i18n';
import { finnImage } from '../lib/sanitize';
import type { Settings, TrackedListing } from '../lib/types';
import { upcoming, viewingPlan, type PlanDay, type PlanItem } from '../lib/viewings';
import * as act from '../ui/actions';
import { downloadIcs, eventsIcs, viewingEvent } from '../ui/calendar';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import { TagMarks, Toast, type ToastState } from '../ui/components';
import { PhotoButton } from './BookPhotos';
import { photoKey } from '../lib/finn/media';
import { safeImageUrl } from '../lib/sanitize';


function dayHeading(day: string): string {
  // Noon UTC on that date is the same date in Norway, summer or winter.
  const d = new Date(`${day}T12:00:00Z`);
  const s = dateFormat(tag(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Oslo' }).format(d);
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

const clock = (ms: number) => dateFormat(tag(), { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).format(new Date(ms));

const homeName = (l: TrackedListing) => l.facts.address || l.facts.title || l.id;

/** "A, B og 2 til": at most two names, then a count. */
const names = (ls: TrackedListing[]) => (ls.length <= 2 ? ls.map(homeName).join(', ') : `${ls.slice(0, 2).map(homeName).join(', ')} ${t('andMore', { n: ls.length - 2 })}`);

/**
 * The viewing plan: upcoming viewings for the homes in the book, day by day,
 * with clashes pointed out and one file to put them all in the calendar.
 */
export function Viewings({ book, settings }: { book: Map<string, TrackedListing>; settings: Settings }) {
  const [toast, setToast] = useState<ToastState>();
  const plan = useMemo(() => viewingPlan(book.values()), [book]);
  const items = plan.flatMap((d) => d.items);
  const withoutViewing = [...book.values()].filter(
    (l) => !l.rejected && (!l.facts.status || l.facts.status === 'active') && upcoming(l.facts.viewings).length === 0,
  ).length;

  const exportAll = async () => {
    downloadIcs('visninger.ics', eventsIcs(items.map((it) => viewingEvent(it.listing, it.viewing))));
    const byListing = new Map<string, string[]>();
    for (const it of items) byListing.set(it.listing.id, [...(byListing.get(it.listing.id) ?? []), it.viewing.start]);
    for (const [id, starts] of byListing) await act.markInCalendar(act.ctxOf(book.get(id)!), starts);
    setToast({ message: addedMessage('ics', items.length) });
  };

  return (
    <section class="bb-plan">
      <header class="bb-plan-head">
        <div>
          <h2 class="bb-serif">{t('viewings')}</h2>
          <p class="bb-muted">{t('planIntro')}</p>
        </div>
        {items.length > 1 && (
          <div class="bb-plan-export">
            <button type="button" class="bb-btn bb-btn--primary" onClick={exportAll} data-bb-plan="export-all">
              <Download aria-hidden="true" />
              {items.length === 2 ? t('planExportBoth') : t('planExportAll')}
            </button>
            <p class="bb-small bb-muted">{items.length === 2 ? t('planExportHintTwo') : t('planExportHint', { n: items.length })}</p>
          </div>
        )}
      </header>

      {items.length === 0 ? (
        <div class="bb-empty">
          <h3 class="bb-serif">{t('planEmptyTitle')}</h3>
          <p>{t('planEmptyBody')}</p>
        </div>
      ) : (
        plan.map((d) => <Day key={d.day} day={d} settings={settings} onToast={setToast} />)
      )}

      {items.length > 0 && withoutViewing > 0 && <p class="bb-small bb-muted bb-plan-foot">{tn('planNoViewingOne', 'planNoViewing', withoutViewing)}</p>}
      <Toast toast={toast} onDone={() => setToast(undefined)} />
    </section>
  );
}

function Day({ day, settings, onToast }: { day: PlanDay; settings: Settings; onToast: (t: ToastState) => void }) {
  const clashing = day.items.filter((it) => it.clashes.length).length;
  return (
    <section class="bb-plan-day" aria-label={dayHeading(day.day)}>
      <h3 class="bb-plan-date">
        <span class="bb-serif">{dayHeading(day.day)}</span>
        {clashing > 1 && (
          <span class="bb-plan-clash-count">
            <TriangleAlert aria-hidden="true" />
            {t('planClashCount', { n: clashing })}
          </span>
        )}
      </h3>
      <ol class="bb-plan-list">
        {day.items.map((it) => (
          <PlanRow key={`${it.listing.id}-${it.startMs}`} it={it} settings={settings} onToast={onToast} />
        ))}
      </ol>
    </section>
  );
}

function PlanRow({ it, settings, onToast }: { it: PlanItem; settings: Settings; onToast: (t: ToastState) => void }) {
  const l = it.listing;
  const f = l.facts;
  const cost = monthlyCost(l.kind, f, l.overrides, settings);
  const cover = act.coverImage(l);
  const img = finnImage(cover, 240);
  const details = [placeLine(f.localArea, f.city), f.propertyType, f.bedrooms ? `${f.bedrooms} ${t('bedroomsShort')}` : null, l.kind === 'rent' ? t('rent') : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <li class={`bb-plan-item${it.clashes.length ? ' is-clash' : ''}`} data-bb-plan-item={l.id}>
      <div class="bb-plan-time bb-num" title={it.endGuessed ? t('planEndGuessed') : undefined}>
        <span>{clock(it.startMs)}</span>
        <span class={`bb-plan-until${it.endGuessed ? ' is-guess' : ''}`}>
          {'–'}
          {clock(it.endMs)}
        </span>
      </div>
      {img ? (
        <PhotoButton listing={l} uri={photoKey(safeImageUrl(cover) ?? '')}>
          <img class="bb-thumb" src={img} alt="" width={72} height={52} loading="lazy" decoding="async" />
        </PhotoButton>
      ) : <span class="bb-thumb bb-thumb--none">{l.kind === 'rent' ? <KeyRound /> : <House />}</span>}
      <div class="bb-plan-home">
        <a class="bb-home-addr" href={listingUrl(l.id, l.url)} target="_blank" rel="noopener">
          {homeName(l)}
        </a>
        <span class="bb-home-place">
          {details}
          {!cost.incomplete && (
            <>
              {details ? ' · ' : ''}≈ <span class="bb-num">{kr(cost.monthly, { round: 100 })}</span>
              {t('perMonth')}
            </>
          )}
        </span>
        {l.tags.length > 0 && <TagMarks ids={l.tags} tags={settings.tags} />}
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
              ? t('planTight', { n: it.tightGapMin, home: homeName(it.tightWith) })
              : t('planBackToBack', { home: homeName(it.tightWith) })}
          </span>
        )}
      </div>
      <div class="bb-plan-act">
        <CalendarAction
          ctx={act.ctxOf(l)}
          viewing={it.viewing}
          link={settings.calendarLink}
          note={l.note}
          inCalendar={it.inCalendar}
          onAdded={(how) => onToast({ message: addedMessage(how) })}
        >
          {it.inCalendar ? t('planInCalendar') : undefined}
        </CalendarAction>
      </div>
    </li>
  );
}
