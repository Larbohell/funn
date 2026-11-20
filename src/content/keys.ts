/**
 * Single-key shortcuts on search pages ("bla med tastene").
 *
 * Our UI lives in closed shadow roots that stop key events from reaching the
 * page (main.tsx), so a click on one of our card buttons would otherwise
 * swallow every key after it. Those roots hand keys to `fromShadow`, the page
 * hands keys to a window listener, and both end up in the one handler the
 * search app has set. Keys typed into a field, ours or Finn's, are never used.
 */
import { BRAND } from '../brand';

type Handler = (e: KeyboardEvent) => void;
let handler: Handler | undefined;

export function setKeyHandler(h: Handler | undefined) {
  handler = h;
}

/** Dialogs open over the search (the photo viewer): their keys are their own. */
let held = 0;
export function holdKeys(): () => void {
  held++;
  return () => {
    held = Math.max(0, held - 1);
  };
}

/** Inputs that take no typing: a filter checkbox keeps focus after a click,
 *  and the keys must still work from there. */
const NOT_TEXT = /^(checkbox|radio|button|submit|reset|image|file|color|range)$/;

export function isTyping(el: EventTarget | null): boolean {
  const n = el as HTMLElement | null;
  if (!n || !n.tagName) return false;
  if (n.tagName === 'INPUT') return !NOT_TEXT.test((n as HTMLInputElement).type);
  return n.isContentEditable || /^(TEXTAREA|SELECT)$/.test(n.tagName);
}

/** Space and Enter on a button, link or checkbox press it. */
function presses(e: KeyboardEvent): boolean {
  if (e.key !== ' ' && e.key !== 'Enter') return false;
  const n = e.target as HTMLElement | null;
  return !!n?.tagName && /^(BUTTON|A|SUMMARY|INPUT)$/.test(n.tagName);
}

/** A key pressed inside one of our shadow roots. */
export function fromShadow(e: KeyboardEvent) {
  if (!handler || held || e.type !== 'keydown' || isTyping(e.target) || presses(e)) return;
  handler(e);
}

const ARROWS = /^Arrow(Up|Down|Left|Right)$/;

/**
 * A key pressed on Finn's page. Arrows are heard on their way down (capture),
 * so a Finn handler that stops them on the way up can't leave them to scroll
 * the page; other keys on the way up, after Finn's own dialogs had their say.
 */
export function fromPage(e: KeyboardEvent) {
  if (!handler || held || isTyping(e.target) || presses(e)) return;
  // Keys inside our own UI are passed on by its shadow root (fromShadow).
  if ((e.target as Element | null)?.closest?.(`[data-${BRAND.slug}]`)) return;
  if (ARROWS.test(e.key) !== (e.eventPhase === Event.CAPTURING_PHASE)) return;
  handler(e);
}

/**
 * Lets go of the button or link the keys were pressed on. After next or previous the
 * keys belong to another home, so Space and Enter must not press the button
 * that still has focus on the home you left (it would unsave it, say).
 */
export function release(e: KeyboardEvent) {
  const el = e.composedPath()[0] as HTMLElement | undefined;
  if (el && el !== document.body && typeof el.blur === 'function' && el.matches?.('button, a, summary, [tabindex]')) el.blur();
}
