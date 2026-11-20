/**
 * Boligbok's own hover notes, in place of the browser's grey title tooltips.
 *
 * Anything with `data-bb-tip="…"` gets a small note on hover (after a short
 * pause) and when it gets keyboard focus. `data-bb-tip-title` adds a bold
 * first line, for when the note explains a button rather than names it.
 *
 * - Framework free and small, so the script that runs on every Finn page can
 *   use it too.
 * - One note at a time per script. It is drawn in a "layer" the caller gives
 *   (a top-level shadow host on Finn, the body in the book), so it never gets
 *   clipped by a card or stacked under the next one.
 * - Accessible: shown on keyboard focus, read out through aria-describedby
 *   (a hidden copy lives in the trigger's own root, since ids don't cross
 *   shadow roots), Escape dismisses it, the pointer can move onto it, and it
 *   always stays inside the viewport. Notes add to what's on screen; they
 *   never carry the only copy of something important.
 */

export const TIP = 'data-bb-tip';
export const TIP_TITLE = 'data-bb-tip-title';
/**
 * A small ledger under the note: one row per line, "label<TAB>amount". A line
 * starting with "=" is a total (ruled above), "=!" a total that is a warning.
 */
export const TIP_ROWS = 'data-bb-tip-rows';

/** Builds a TIP_ROWS value. */
export function tipRows(rows: { label: string; amount: string; total?: boolean; warn?: boolean }[]): string {
  const clean = (x: string) => x.replace(/[\t\n]/g, ' ');
  return rows.map((r) => `${r.total ? (r.warn ? '=!' : '=') : ''}${clean(r.label)}\t${clean(r.amount)}`).join('\n');
}
/** Only show the note when the element's own text is cut off (ellipsis or line clamp). */
export const IF_CUT = 'data-bb-tip-if-cut';

const SHOW_DELAY = 450;
const WARM_FOR = 700;
const HIDE_DELAY = 120;
const MARGIN = 8;
const GAP = 8;

type Root = Document | ShadowRoot;

interface Shown {
  trigger: HTMLElement;
  root: Root;
  byFocus: boolean;
}

let layerOf: (() => HTMLElement) | undefined;
let note: HTMLDivElement | undefined;
let shown: Shown | undefined;
let pending: { trigger: HTMLElement; root: Root; timer: number } | undefined;
let hideTimer = 0;
let lastHidden = 0;
/** After a click or Escape, a trigger stays quiet until the pointer leaves it. */
let quiet: HTMLElement | undefined;
let lastKey = 0;
/**
 * Where the pointer was pressed. Until it moves away from there, no new note
 * opens: pinning a photo or ruling out a card moves the layout, another button
 * slides under the still pointer, and its note would pop up uninvited (and eat
 * the next Escape meant for the dialog).
 */
let pressedAt: { x: number; y: number } | undefined;
const descs = new WeakMap<Root, HTMLElement>();
let seq = 0;
let globalsOn = false;

function tipOf(el: Element | null): HTMLElement | undefined {
  const t = el?.closest<HTMLElement>(`[${TIP}]`);
  return t && t.getAttribute(TIP) ? t : undefined;
}

function element(): HTMLDivElement {
  if (note?.isConnected) return note;
  note = document.createElement('div');
  note.className = 'bb-tip';
  // Screen readers get the words through aria-describedby on the trigger.
  note.setAttribute('aria-hidden', 'true');
  note.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  note.addEventListener('pointerleave', () => {
    if (shown && !shown.byFocus) scheduleHide();
  });
  (layerOf?.() ?? document.body).append(note);
  return note;
}

/** The hidden copy screen readers get, in the same root as the trigger. */
function descFor(root: Root): HTMLElement {
  let d = descs.get(root);
  if (d?.isConnected) return d;
  d = document.createElement('span');
  d.id = `bb-tip-desc-${++seq}`;
  d.setAttribute('aria-hidden', 'true');
  d.hidden = true;
  (root instanceof Document ? root.body : root).append(d);
  descs.set(root, d);
  return d;
}

interface Row {
  label: string;
  amount: string;
  total: boolean;
  warn: boolean;
}

function words(trigger: HTMLElement): { title: string; text: string; rows: Row[] } {
  const rows: Row[] = [];
  for (const line of (trigger.getAttribute(TIP_ROWS) ?? '').split('\n')) {
    if (!line.trim()) continue;
    const warn = line.startsWith('=!');
    const total = line.startsWith('=');
    const [label = '', amount = ''] = line.slice(warn ? 2 : total ? 1 : 0).split('\t');
    rows.push({ label: label.trim(), amount: amount.trim(), total, warn });
  }
  return { title: trigger.getAttribute(TIP_TITLE)?.trim() ?? '', text: trigger.getAttribute(TIP)?.trim() ?? '', rows };
}

function show(trigger: HTMLElement, root: Root, byFocus: boolean) {
  clearTimeout(hideTimer);
  if (shown?.trigger === trigger) {
    shown.byFocus ||= byFocus;
    return;
  }
  if (shown) hide(false);
  const { title, text, rows } = words(trigger);
  if (!text || !trigger.isConnected) return;
  // Text that only needs a note when it's cut short on screen.
  if (trigger.hasAttribute(IF_CUT) && trigger.scrollWidth <= trigger.clientWidth && trigger.scrollHeight <= trigger.clientHeight + 1) return;
  const anchor = trigger.getBoundingClientRect();
  if (!anchor.width && !anchor.height) return;

  const el = element();
  el.replaceChildren();
  if (title) {
    const b = document.createElement('strong');
    b.className = 'bb-tip-title';
    b.textContent = title;
    el.append(b);
  }
  const p = document.createElement('span');
  p.className = 'bb-tip-text';
  p.textContent = text;
  el.append(p);
  if (rows.length) {
    const list = document.createElement('span');
    list.className = 'bb-tip-rows';
    for (const r of rows) {
      const row = document.createElement('span');
      row.className = `bb-tip-row${r.total ? ' is-total' : ''}${r.warn ? ' is-warn' : ''}`;
      const l = document.createElement('span');
      l.textContent = r.label;
      const lead = document.createElement('span');
      lead.className = 'bb-tip-lead';
      const a = document.createElement('span');
      a.className = 'bb-tip-amt';
      a.textContent = r.amount;
      row.append(l, lead, a);
      list.append(row);
    }
    el.append(list);
  }
  place(el, anchor);
  el.classList.add('is-on');

  // Tell screen readers, unless the note only repeats the button's name.
  const name = (trigger.getAttribute('aria-label') ?? trigger.textContent ?? '').trim().toLowerCase();
  const full = [title, text, ...rows.map((r) => `${r.label} ${r.amount}`)].filter((x) => x && x.toLowerCase() !== name).join('. ');
  if (full) {
    const d = descFor(root);
    d.textContent = full;
    const ids = (trigger.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    if (!ids.includes(d.id)) trigger.setAttribute('aria-describedby', [...ids, d.id].join(' '));
  }
  shown = { trigger, root, byFocus };
}

function place(el: HTMLDivElement, a: DOMRect) {
  const vw = document.documentElement.clientWidth || innerWidth;
  const vh = innerHeight;
  el.style.maxWidth = `${Math.min(280, vw - MARGIN * 2)}px`;
  el.style.left = '0px';
  el.style.top = '0px';
  const r = el.getBoundingClientRect();
  // Above by default (the pointer would cover a note below); below when the
  // top of the screen is too close.
  const below = a.top - GAP - r.height < MARGIN && a.bottom + GAP + r.height <= vh - MARGIN;
  const top = below ? a.bottom + GAP : Math.max(MARGIN, a.top - GAP - r.height);
  const centre = a.left + a.width / 2;
  const left = Math.min(Math.max(MARGIN, centre - r.width / 2), Math.max(MARGIN, vw - MARGIN - r.width));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.setProperty('--nib', `${Math.round(Math.min(Math.max(12, centre - left), r.width - 12))}px`);
  el.classList.toggle('bb-tip--below', below);
}

function hide(keepQuiet = true) {
  clearTimeout(hideTimer);
  cancelPending();
  if (!shown) return;
  const { trigger, root } = shown;
  const d = descs.get(root);
  if (d) {
    const ids = (trigger.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== d.id);
    if (ids.length) trigger.setAttribute('aria-describedby', ids.join(' '));
    else trigger.removeAttribute('aria-describedby');
  }
  // Quiet only applies to the pointer: a keyboard note dismissed with Escape
  // should still appear when the mouse comes to the button.
  if (keepQuiet && !shown.byFocus) quiet = trigger;
  note?.classList.remove('is-on');
  shown = undefined;
  lastHidden = performance.now();
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => hide(false), HIDE_DELAY);
}

function cancelPending() {
  if (pending) clearTimeout(pending.timer);
  pending = undefined;
}

function onOver(root: Root) {
  return (e: Event) => {
    const pe = e as PointerEvent;
    if (pe.pointerType === 'touch') return;
    const t = tipOf(pe.target as Element);
    if (!t) return;
    if (t === quiet) return;
    if (pressedAt && Math.abs(pe.clientX - pressedAt.x) < 3 && Math.abs(pe.clientY - pressedAt.y) < 3) return;
    pressedAt = undefined;
    if (shown?.trigger === t) {
      clearTimeout(hideTimer);
      return;
    }
    if (pending?.trigger === t) return;
    cancelPending();
    const warm = !!shown || performance.now() - lastHidden < WARM_FOR;
    if (warm) return show(t, root, false);
    pending = { trigger: t, root, timer: window.setTimeout(() => (pending = undefined, show(t, root, false)), SHOW_DELAY) };
  };
}

function onOut(e: Event) {
  const t = tipOf(e.target as Element);
  if (!t) return;
  const to = (e as PointerEvent).relatedTarget as Node | null;
  if (to && t.contains(to)) return;
  if (quiet === t) quiet = undefined;
  if (pending?.trigger === t) cancelPending();
  if (shown?.trigger === t && !shown.byFocus) scheduleHide();
}

function onFocusIn(root: Root) {
  return (e: Event) => {
    const t = tipOf(e.target as Element);
    if (!t) return;
    // Only for keyboard focus: a click or a dialog moving focus shouldn't pop a note.
    if (performance.now() - lastKey > 800) return;
    let visible = true;
    try {
      visible = (e.target as Element).matches(':focus-visible');
    } catch {
      /* old engines: trust the key check */
    }
    if (visible) show(t, root, true);
  };
}

function onFocusOut(e: Event) {
  const t = tipOf(e.target as Element);
  if (t && shown?.trigger === t) hide(false);
}

function onKey(e: KeyboardEvent) {
  lastKey = performance.now();
  if (e.key === 'Escape' && shown) {
    hide();
    // Also stops the photo viewer's and popovers' own Escape listeners on
    // window (registered after ours), so one press closes only the note.
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}

/** Hides any note now, e.g. when a dialog opens over its trigger. */
export function dismissTip() {
  hide();
}

function globals() {
  if (globalsOn) return;
  globalsOn = true;
  // Capture on window sees keys before any shadow root stops them.
  window.addEventListener('keydown', onKey, true);
  const away = () => hide(false);
  window.addEventListener('scroll', away, true);
  window.addEventListener('resize', away);
  window.addEventListener('blur', away);
  window.addEventListener(
    'pointerdown',
    (e) => {
      pressedAt = { x: e.clientX, y: e.clientY };
      if (shown) hide();
      else cancelPending();
    },
    true,
  );
}

/**
 * Starts tips for everything with `data-bb-tip` inside `root`. Call it for
 * each shadow root (or the document). `layer` is where the note is drawn;
 * the first caller's layer is used for the whole script.
 */
export function installTips(root: Root, layer?: () => HTMLElement): () => void {
  if (layer && !layerOf) layerOf = layer;
  globals();
  const over = onOver(root);
  const focus = onFocusIn(root);
  root.addEventListener('pointerover', over);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', focus);
  root.addEventListener('focusout', onFocusOut);
  return () => {
    if (shown?.root === root) hide(false);
    root.removeEventListener('pointerover', over);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('focusin', focus);
    root.removeEventListener('focusout', onFocusOut);
  };
}

/** Props for a Preact element: `{...tip('Legger boligen øverst …', 'Fest')}`. */
export function tip(text: string | undefined, title?: string): Record<string, string | undefined> {
  return { [TIP]: text || undefined, [TIP_TITLE]: (text && title) || undefined };
}
