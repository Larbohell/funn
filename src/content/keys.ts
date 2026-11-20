/**
 * Single-key shortcuts on search pages ("bla med tastene").
 *
 * Our UI lives in closed shadow roots that stop key events from reaching the
 * page (main.tsx), so a click on one of our card buttons would otherwise
 * swallow every key after it. Those roots hand keys to `fromShadow`, the page
 * hands keys to a window listener, and both end up in the one handler the
 * search app has set. Keys typed into a field, ours or Finn's, are never used.
 */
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

export function isTyping(el: EventTarget | null): boolean {
  const n = el as HTMLElement | null;
  if (!n || !n.tagName) return false;
  return n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName);
}

/** A key pressed inside one of our shadow roots. */
export function fromShadow(e: KeyboardEvent) {
  if (!handler || held || e.type !== 'keydown' || isTyping(e.target)) return;
  // Space and Enter on one of our buttons press that button.
  const tag = (e.target as HTMLElement | null)?.tagName;
  if ((e.key === ' ' || e.key === 'Enter') && (tag === 'BUTTON' || tag === 'A')) return;
  handler(e);
}

/** A key pressed on Finn's page. */
export function fromPage(e: KeyboardEvent) {
  if (!handler || held || isTyping(e.target)) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if ((e.key === ' ' || e.key === 'Enter') && (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY')) return;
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
