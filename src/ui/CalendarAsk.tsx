/**
 * Asked once, the first time the user presses any "Add to calendar" button
 * (search card, quick look, listing panel, the book): which calendar should
 * viewings go to? Picking one saves it (Settings.calendarLink) and adds the
 * viewing there right away; closing keeps the calendar file. Never asked
 * again either way; the choice can be changed in Settings.
 *
 * One host per page draws it (the search overlay, the listing panel, the
 * book), so it floats above everything wherever the button sits.
 */
import { Settings as SettingsIcon, X } from 'lucide-preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import iconSvg from '../../assets/icon.svg?raw';
import { BRAND } from '../brand';
import { t } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { CalendarLink } from '../lib/types';
import { openDashboard } from './actions';

interface Ask {
  anchor: Element;
  /** Adds the viewing with the calendar picked; runs inside the click, so a new tab or download is allowed. */
  perform: (link: CalendarLink) => void;
}

let current: Ask | undefined;
const listeners = new Set<() => void>();
let hosts = 0;

/** True when a host is there to ask; otherwise the button just does its job. */
export function canAskCalendar() {
  return hosts > 0;
}

export function askCalendar(ask: Ask) {
  current = ask;
  listeners.forEach((f) => f());
}

function close() {
  current = undefined;
  listeners.forEach((f) => f());
}

const CHOICES: { link: CalendarLink; name: string; what?: string }[] = [
  { link: 'google', name: 'calAskGoogle' },
  { link: 'outlook', name: 'calAskOutlook', what: 'calAskOutlookWhat' },
  { link: 'office', name: 'calAskOffice', what: 'calAskOfficeWhat' },
  { link: 'ics', name: 'calAskIcs', what: 'calAskIcsWhat' },
];

export function CalendarAskHost(props: { inBook?: boolean }) {
  const [ask, setAsk] = useState(current);
  useEffect(() => {
    hosts++;
    const f = () => setAsk(current);
    listeners.add(f);
    return () => {
      hosts--;
      listeners.delete(f);
    };
  }, []);
  if (!ask) return null;
  return <Pop key={String(Math.random())} ask={ask} inBook={props.inBook} />;
}

function Pop({ ask, inBook }: { ask: Ask; inBook?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>();

  // Next to the button, below it if there is room, else above. Measured
  // once drawn, so a positioned container around us can't throw it off.
  const place = () => {
    const el = ref.current;
    if (!el || !ask.anchor.isConnected) return close();
    const a = ask.anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let top = a.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - 8 - h);
    const left = Math.max(8, Math.min(a.right - w, window.innerWidth - w - 8));
    // Where 0,0 actually lands for us.
    el.style.top = '0px';
    el.style.left = '0px';
    const o = el.getBoundingClientRect();
    setPos({ top: top - o.top, left: left - o.left });
  };
  useLayoutEffect(place, []);
  useEffect(() => {
    const on = () => place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      dismiss();
    };
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const pick = (link: CalendarLink) => {
    saveSettings({ calendarLink: link, calendarAsked: true });
    close();
    ask.perform(link);
  };
  const dismiss = () => {
    saveSettings({ calendarAsked: true });
    close();
  };
  const toSettings = (e: MouseEvent) => {
    e.preventDefault();
    if (inBook) location.hash = 'settings';
    else openDashboard('settings');
    dismiss();
  };

  return (
    <div
      ref={ref}
      class="bb-cal-ask"
      role="dialog"
      aria-labelledby="bb-cal-ask-title"
      data-bb-cal-ask=""
      style={pos ? { top: `${pos.top}px`, left: `${pos.left}px` } : { opacity: 0, top: 0, left: 0 }}
    >
      <div class="bb-cal-ask-head">
        <span class="bb-funn-brand">
          <span class="bb-funn-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg }} />
          {BRAND.name}
        </span>
        <span class="bb-cal-ask-tools">
          <a class="bb-icon-btn" href="#settings" aria-label={t('calAskSettings')} data-bb-tip={t('calAskSettings')} data-bb-cal-ask-settings="" onClick={toSettings}>
            <SettingsIcon />
          </a>
          <button type="button" class="bb-icon-btn" aria-label={t('close')} data-bb-cal-ask-close="" onClick={dismiss}>
            <X />
          </button>
        </span>
      </div>
      <h2 id="bb-cal-ask-title" class="bb-cal-ask-title">
        {t('calAskTitle')}
      </h2>
      <ul class="bb-cal-ask-list" role="list">
        {CHOICES.map((c) => (
          <li key={c.link}>
            <button type="button" class="bb-cal-ask-choice" data-bb-cal-pick={c.link} onClick={() => pick(c.link)}>
              <span class="bb-cal-ask-name">{t(c.name as 'calAskIcs')}</span>
              {c.what && <span class="bb-cal-ask-what">{t(c.what as 'calAskIcsWhat')}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p class="bb-cal-ask-foot">{t('calAskFoot')}</p>
    </div>
  );
}
