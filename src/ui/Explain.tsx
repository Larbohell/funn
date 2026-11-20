import { CircleHelp } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { explain, whatIs, whatIsThis, type ExplainKey } from '../lib/explain';

/** One open note at a time per section. */
export function useExplain() {
  const [open, setOpen] = useState<ExplainKey>();
  return { open, toggle: (k: ExplainKey) => setOpen((o) => (o === k ? undefined : k)) };
}
export type Explainer = ReturnType<typeof useExplain>;

/**
 * The "Hva er dette?" control. `text` shows the words (roomy places); the
 * default is a small question mark next to a label, named for screen readers.
 */
export function WhatIs(props: { k: ExplainKey; label: string; x: Explainer; text?: boolean }) {
  const open = props.x.open === props.k;
  return (
    <button
      type="button"
      class={props.text ? 'bb-whatis bb-whatis--text' : 'bb-whatis'}
      aria-expanded={open}
      aria-controls={`bb-x-${props.k}`}
      data-bb-tip={props.text ? undefined : whatIsThis()}
      onClick={(e) => {
        e.stopPropagation();
        props.x.toggle(props.k);
      }}
    >
      {props.text ? whatIsThis() : <CircleHelp aria-hidden="true" />}
      {!props.text && <span class="bb-sr">{whatIs(props.label)}</span>}
    </button>
  );
}

/** The note itself, written like a pencil note in the margin. */
export function ExplainNote(props: { k: ExplainKey; x: Explainer; why?: string; class?: string }) {
  if (props.x.open !== props.k) return null;
  return (
    <p class={`bb-explain${props.class ? ` ${props.class}` : ''}`} id={`bb-x-${props.k}`} role="note">
      {explain(props.k)}
      {props.why && <span class="bb-explain-why">{props.why}</span>}
    </p>
  );
}
