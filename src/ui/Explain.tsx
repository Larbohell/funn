import { CircleHelp } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { explain, whatIs, type ExplainKey } from '../lib/explain';
import { closePop, openPop } from './tips';

let seq = 0;

/**
 * A "?" button whose note opens in a small floating slip (ui/tips.ts), so
 * nothing on the page moves. Give it a money word (`k`) for the standard note,
 * or your own `text`. `label` names what the note is about: the button's
 * screen-reader name and the note's bold first line. `link` shows words in
 * place of the question mark (roomy places), e.g. "Hvorfor spør vi om dette?".
 */
export function Help(props: { k?: ExplainKey; text?: string; label: string; why?: string; link?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [id] = useState(() => `bb-help-${++seq}`);
  const text = props.text ?? (props.k ? explain(props.k) : '');
  const title = props.link ? undefined : props.label;

  // Keep the open note's words current (the user's own numbers can change).
  useEffect(() => {
    if (open && btn.current) openPop(btn.current, { title, text, why: props.why }, () => setOpen(false));
  }, [open, title, text, props.why]);
  useEffect(() => () => btn.current && closePop(btn.current), []);

  return (
    <>
      <button
        ref={btn}
        type="button"
        class={props.link ? 'bb-whatis bb-whatis--text' : 'bb-whatis'}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          e.stopPropagation();
          if (open) closePop(btn.current!);
          else setOpen(true);
        }}
      >
        {props.link ?? <CircleHelp aria-hidden="true" />}
        {!props.link && <span class="bb-sr">{whatIs(props.label)}</span>}
      </button>
      {/* What screen readers hear; the slip on screen is a drawing of it. */}
      <span class="bb-sr" id={id} role="status">
        {open ? [text, props.why].filter(Boolean).join(' ') : ''}
      </span>
    </>
  );
}
