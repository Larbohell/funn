import { CalendarCheck, CalendarPlus } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { weekdayTime } from '../lib/format';
import { t } from '../lib/i18n';
import type { ListingContext } from '../lib/store';
import type { CalendarLink, Viewing } from '../lib/types';
import * as act from './actions';
import { askCalendar, canAskCalendar } from './CalendarAsk';
import { downloadIcs, eventsIcs, viewingEvent, webCalendarUrl } from './calendar';

/**
 * Says what the button will do with the user's calendar setting. Before the
 * user has picked a calendar the press asks first, so it just says "add".
 */
export function calendarTitle(link: CalendarLink, v: Viewing, asked = true): string {
  const when = weekdayTime(v.start);
  if (!asked) return t('calTitleAsk', { when });
  if (link === 'google') return t('calTitleGoogle', { when });
  if (link === 'outlook' || link === 'office') return t('calTitleOutlook', { when });
  return t('calTitleIcs', { when });
}

/**
 * "Add to calendar" for one viewing. With the .ics setting it downloads a
 * file; with a web calendar it is a plain link that opens the calendar in a
 * new tab, the event filled in. Either way the viewing is remembered as
 * being in the user's calendar.
 */
export function CalendarAction(props: {
  ctx: ListingContext;
  viewing: Viewing;
  link: CalendarLink;
  /** The user has picked a calendar; until then the first press asks (CalendarAsk). */
  asked: boolean;
  note?: string;
  inCalendar?: boolean;
  /** Icon-only button (cards, table rows). */
  icon?: boolean;
  class?: string;
  children?: ComponentChildren;
  onAdded?: (how: CalendarLink) => void;
}) {
  const { ctx, viewing, link } = props;
  const event = viewingEvent({ ...ctx, note: props.note }, viewing);
  const title = calendarTitle(link, viewing, props.asked);
  const Icon = props.inCalendar ? CalendarCheck : CalendarPlus;
  const body = props.icon ? <Icon aria-hidden="true" /> : (
    <>
      <Icon aria-hidden="true" />
      {props.children ?? t('addToCalendar')}
    </>
  );
  const cls = (props.class ?? (props.icon ? 'bb-icon-btn' : 'bb-btn bb-btn--quiet')) + (props.inCalendar ? ' is-added' : '');
  const added = (how: CalendarLink = link) => {
    act.markInCalendar(ctx, [viewing.start]);
    props.onAdded?.(how);
  };
  /** First press ever: ask which calendar, then add it there. Returns true when asking. */
  const asking = (e: MouseEvent) => {
    if (props.asked || !canAskCalendar()) return false;
    e.preventDefault();
    const anchor = e.currentTarget as Element;
    askCalendar({
      anchor,
      perform: (how) => {
        if (how === 'ics') downloadIcs(`visning-${ctx.id}.ics`, eventsIcs([event]), anchor);
        else window.open(webCalendarUrl(how, event), '_blank', 'noopener,noreferrer');
        added(how);
      },
    });
    return true;
  };

  if (link === 'ics') {
    return (
      <button
        type="button"
        class={cls}
        data-bb-tip={title}
        aria-label={props.icon ? title : undefined}
        aria-pressed={props.icon ? !!props.inCalendar : undefined}
        data-bb-cal="ics"
        onClick={(e) => {
          e.stopPropagation();
          if (asking(e)) return;
          downloadIcs(`visning-${ctx.id}.ics`, eventsIcs([event]), e.currentTarget as Element);
          added();
        }}
      >
        {body}
      </button>
    );
  }
  return (
    <a
      class={cls}
      href={webCalendarUrl(link, event)}
      target="_blank"
      rel="noopener noreferrer"
      data-bb-tip={title}
      aria-label={props.icon ? title : undefined}
      data-bb-cal={link}
      onClick={(e) => {
        e.stopPropagation();
        if (asking(e)) return;
        added();
      }}
    >
      {body}
    </a>
  );
}

/** The confirmation after a viewing went to the calendar. */
export function addedMessage(how: CalendarLink, n = 1): string {
  if (how === 'ics') return n === 2 ? t('calAddedIcsTwo') : n > 1 ? t('calAddedIcsMany', { n }) : t('calAddedIcs');
  return t('calAddedWeb');
}
