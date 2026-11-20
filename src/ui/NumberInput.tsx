import type { JSX, RefObject } from 'preact';
import { formatTyping, normalizeNumber, numStyle } from '../lib/numberInput';

type Rest = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onInput' | 'onPaste' | 'onBeforeInput' | 'inputMode' | 'ref'>;

/**
 * A text field for amounts that groups thousands as you type ("2 150 000"),
 * keeps the caret beside the digit it was next to, steps over the spaces when
 * deleting, and cleans up pasted values ("kr 2.150.000"). The text it hands
 * back is what the field shows; read the number with parseTyped/parseInput.
 */
export function NumberInput(props: Rest & { value: string; onText: (s: string) => void; decimals?: number; inputRef?: RefObject<HTMLInputElement> }) {
  const { value, onText, decimals = 0, inputRef, ...rest } = props;
  const style = () => numStyle(decimals);

  // Writes straight into the element first, so the browser's caret is placed
  // before Preact re-renders with the same value (and leaves it alone).
  const apply = (el: HTMLInputElement, text: string, caret: number) => {
    const f = formatTyping(text, caret, style());
    if (el.value !== f.text) el.value = f.text;
    el.setSelectionRange(f.caret, f.caret);
    onText(f.text);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      autoComplete="off"
      spellcheck={false}
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      value={value}
      onBeforeInput={(e) => {
        // Backspace right after a space (or Delete right before one) would
        // only remove the space, which comes straight back. Take the digit.
        const el = e.currentTarget;
        const t = e.inputType;
        const a = el.selectionStart ?? 0;
        if (a !== el.selectionEnd || (t !== 'deleteContentBackward' && t !== 'deleteContentForward')) return;
        const g = style().group;
        if (t === 'deleteContentBackward' && a >= 2 && el.value[a - 1] === g) {
          e.preventDefault();
          apply(el, el.value.slice(0, a - 2) + el.value.slice(a - 1), a - 2);
        } else if (t === 'deleteContentForward' && el.value[a] === g && a + 1 < el.value.length) {
          e.preventDefault();
          apply(el, el.value.slice(0, a + 1) + el.value.slice(a + 2), a + 1);
        }
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        // Leave an input method alone mid-word; compositionend formats it.
        if ((e as unknown as InputEvent).isComposing) return onText(el.value);
        apply(el, el.value, el.selectionStart ?? el.value.length);
      }}
      onCompositionEnd={(e) => {
        const el = e.currentTarget;
        apply(el, el.value, el.selectionStart ?? el.value.length);
      }}
      onPaste={(e) => {
        const el = e.currentTarget;
        const raw = e.clipboardData?.getData('text/plain');
        if (raw == null) return;
        e.preventDefault();
        const clean = normalizeNumber(raw, style());
        const a = el.selectionStart ?? 0;
        const b = el.selectionEnd ?? a;
        apply(el, el.value.slice(0, a) + clean + el.value.slice(b), a + clean.length);
      }}
    />
  );
}
