import { Plus, Check, Bookmark, BookmarkCheck } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { amount, parseInput } from '../lib/format';
import { formatTyping, numStyle } from '../lib/numberInput';
import { NumberInput } from './NumberInput';
import type { TagColor, TagDef } from '../lib/types';

export const TAG_COLORS: TagColor[] = ['green', 'yellow', 'blue', 'pink', 'orange', 'grey'];
const COLOR_KEY = { green: 'colorGreen', yellow: 'colorYellow', blue: 'colorBlue', pink: 'colorPink', orange: 'colorOrange', grey: 'colorGrey' } as const;
/** A tag colour's name in the user's language. */
export const colorName = (c: TagColor) => t(COLOR_KEY[c]);

export function tagLabel(tag: TagDef): string {
  if (tag.builtIn === 'strong') return t('tagStrong');
  if (tag.builtIn === 'maybe') return t('tagMaybe');
  return tag.label ?? '';
}

export function newTagId(label: string): string {
  const slug = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return `${slug || 'tag'}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * The save toggle: a bookmark, with the word beside it in the panel and on
 * its own on search cards. Saving is instant; unsaving is the caller's call,
 * since a home with tags or a note asks first (see UnsaveConfirm).
 */
export function SaveToggle(props: { saved: boolean; onToggle: (el: HTMLElement) => void; icon?: boolean }) {
  const label = t(props.saved ? 'savedHome' : 'saveHome');
  const hint = t(props.saved ? 'savedHomeHint' : 'saveHomeHint');
  return (
    <button
      type="button"
      class={props.icon ? 'bb-icon-btn bb-save-icon' : 'bb-save'}
      aria-pressed={props.saved}
      data-bb-tip-title={props.icon ? label : undefined}
      data-bb-tip={hint}
      aria-label={props.icon ? label : undefined}
      data-bb-save={props.saved ? 'saved' : 'unsaved'}
      onClick={(e) => props.onToggle(e.currentTarget as HTMLElement)}
    >
      {props.saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
      {!props.icon && <span>{label}</span>}
    </button>
  );
}

/** "Remove this home from your book? Your tags and note go with it." */
export function UnsaveConfirm(props: { loss: 'both' | 'tags' | 'note'; onConfirm: () => void; onCancel: () => void; autoFocus?: boolean }) {
  const keep = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (props.autoFocus) keep.current?.focus({ preventScroll: true });
  }, []);
  const lose = props.loss === 'both' ? 'unsaveLoseBoth' : props.loss === 'tags' ? 'unsaveLoseTags' : 'unsaveLoseNote';
  return (
    <div class="bb-unsave" role="group" aria-label={t('unsaveAsk')}>
      <p>
        <strong>{t('unsaveAsk')}</strong> {t(lose)}
      </p>
      <div class="bb-row">
        <button type="button" class="bb-btn bb-btn--pen bb-btn--small" data-bb-unsave="confirm" onClick={props.onConfirm}>
          {t('removeFromBook')}
        </button>
        <button ref={keep} type="button" class="bb-btn bb-btn--quiet bb-btn--small" onClick={props.onCancel}>
          {t('unsaveKeep')}
        </button>
      </div>
    </div>
  );
}

/** A word run over with a highlighter. */
export function Mark({ tag, children }: { tag: TagDef; children?: ComponentChildren }) {
  return (
    <span class="bb-mark" data-color={tag.color}>
      {children ?? tagLabel(tag)}
    </span>
  );
}

export function TagMarks({ ids, tags }: { ids: string[]; tags: TagDef[] }) {
  const defs = ids.map((id) => tags.find((x) => x.id === id)).filter(Boolean) as TagDef[];
  if (!defs.length) return null;
  return (
    <span class="bb-marks">
      {defs.map((d) => (
        <Mark key={d.id} tag={d} />
      ))}
    </span>
  );
}

export function TagPicker(props: {
  tags: TagDef[];
  selected: string[];
  onToggle: (id: string) => void;
  onCreate: (tag: TagDef) => void;
  compact?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [color, setColor] = useState<TagColor>('blue');
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (adding) input.current?.focus();
  }, [adding]);

  const create = () => {
    const l = label.trim();
    if (!l) return setAdding(false);
    const existing = props.tags.find((x) => tagLabel(x).toLowerCase() === l.toLowerCase());
    if (existing) {
      if (!props.selected.includes(existing.id)) props.onToggle(existing.id);
    } else {
      const tag: TagDef = { id: newTagId(l), label: l, color };
      props.onCreate(tag);
    }
    setLabel('');
    setAdding(false);
  };

  return (
    <div class="bb-tagpick" role="group" aria-label={t('tags')}>
      {props.tags.map((tag) => (
        <button
          key={tag.id}
          type="button"
          class="bb-mark"
          data-color={tag.color}
          aria-pressed={props.selected.includes(tag.id)}
          onClick={() => props.onToggle(tag.id)}
        >
          {tagLabel(tag)}
        </button>
      ))}
      {!adding && (
        <button type="button" class="bb-tag-add" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {props.compact ? '' : t('newTag')}
        </button>
      )}
      {adding && (
        <div class="bb-tag-new">
          <input
            ref={input}
            value={label}
            placeholder={t('newTagPlaceholder')}
            maxLength={32}
            onInput={(e) => setLabel((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') create();
              if (e.key === 'Escape') {
                setLabel('');
                setAdding(false);
              }
            }}
          />
          <div class="bb-swatches" role="radiogroup" aria-label={t('tagColor')}>
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                class="bb-swatch"
                data-color={c}
                role="radio"
                aria-checked={c === color}
                aria-pressed={c === color}
                aria-label={colorName(c)}
                data-bb-tip={colorName(c)}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          <button type="button" class="bb-icon-btn" aria-label={t('add')} onClick={create}>
            <Check />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A number that becomes an input when clicked. Clearing the field and
 * pressing Enter hands the value back to the listing or the default.
 */
export function Editable(props: {
  value: number;
  source?: string;
  format?: (n: number) => string;
  onSave: (n: number | undefined) => void;
  label: string;
  digits?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  // What the field showed when editing began. Leaving it untouched must not
  // turn Finn's number into "your number" (it would stop following Finn).
  const initial = useRef('');
  const input = useRef<HTMLInputElement>(null);
  const fmt = props.format ?? ((n: number) => amount(n));
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);

  if (editing) {
    const commit = () => {
      setEditing(false);
      if (text === initial.current) return;
      const n = parseInput(text);
      if (text.trim() === '') props.onSave(undefined);
      else if (n != null && n >= 0) props.onSave(n);
    };
    return (
      <NumberInput
        inputRef={input}
        class="bb-edit-input"
        decimals={props.digits ?? 0}
        aria-label={props.label}
        value={text}
        onText={setText}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  const missing = props.source === 'missing';
  // A format that returns '' means nothing is entered yet: a blank line to fill in.
  const shown = missing ? t('sourceMissing') : fmt(props.value);
  return (
    <button
      type="button"
      class="bb-editable"
      data-source={props.source}
      data-empty={shown ? undefined : ''}
      data-bb-label={props.label}
      onClick={() => {
        const start = missing || !shown ? '' : formatTyping(amount(props.value, props.digits ?? 0), 0, numStyle(props.digits ?? 0)).text;
        initial.current = start;
        setText(start);
        setEditing(true);
      }}
    >
      <span class="bb-sr">
        {props.label}: {shown ? '' : t('notSet')}
      </span>
      {shown}
    </button>
  );
}

/** Ruled note paper that saves as you type. */
/**
 * A note written like on paper. With `onDone` it is a small sheet: Enter (or
 * Cmd/Ctrl+Enter) saves and closes it, Shift+Enter starts a new line.
 */
export function NoteField(props: { value: string; onSave: (s: string) => void; autoFocus?: boolean; rows?: number; kind?: 'buy' | 'rent'; onDone?: () => void }) {
  const [text, setText] = useState(props.value);
  const [state, setState] = useState<'idle' | 'dirty' | 'saved'>('idle');
  const timer = useRef<number>();
  const area = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(text);

  // Follow edits made elsewhere, unless the user is typing here.
  useEffect(() => {
    if (state !== 'dirty' && props.value !== latest.current) {
      setText(props.value);
      latest.current = props.value;
    }
  }, [props.value]);

  useEffect(() => {
    if (props.autoFocus) requestAnimationFrame(() => area.current?.focus({ preventScroll: true }));
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        if (latest.current !== props.value) props.onSave(latest.current);
      }
    };
  }, []);

  // The page grows with what you write, like a notepad, with no resize handle.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    props.onSave(latest.current);
    setState('saved');
  };

  return (
    <div class="bb-note-wrap">
      <textarea
        ref={area}
        class="bb-note"
        rows={props.rows ?? 4}
        value={text}
        placeholder={t(props.kind === 'rent' ? 'notePlaceholderRent' : 'notePlaceholder')}
        onInput={(e) => {
          const v = (e.target as HTMLTextAreaElement).value;
          setText(v);
          latest.current = v;
          setState('dirty');
          if (timer.current) clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, 600);
        }}
        onKeyDown={(e) => {
          if (!props.onDone || e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing) return;
          e.preventDefault();
          if (state === 'dirty') flush();
          props.onDone();
        }}
        onBlur={() => state === 'dirty' && flush()}
      />
      <span class="bb-saved" aria-live="polite" style={{ opacity: state === 'saved' ? 1 : 0 }}>
        {t('saved')}
      </span>
    </div>
  );
}

const REASONS = ['reasonLocation', 'reasonPrice', 'reasonLayout', 'reasonLight', 'reasonNoise', 'reasonCondition'] as const;

/** Picking a reason for striking a listing out. Reasons are optional. */
export function StrikeForm(props: { onStrike: (reason?: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  return (
    <form
      class="bb-strike-form"
      onSubmit={(e) => {
        e.preventDefault();
        props.onStrike(reason.trim() || undefined);
      }}
    >
      <p class="bb-small bb-muted bb-strike-hint">{t('strikeHint')}</p>
      <div class="bb-reasons">
        {REASONS.map((k) => {
          const label = t(k);
          return (
            <button
              key={k}
              type="button"
              class="bb-reason"
              aria-pressed={reason === label}
              onClick={() => setReason(reason === label ? '' : label)}
            >
              {label}
            </button>
          );
        })}
      </div>
      <input
        ref={input}
        class="bb-line-input"
        value={reason}
        placeholder={t('why')}
        maxLength={140}
        onInput={(e) => setReason((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => e.key === 'Escape' && props.onCancel()}
      />
      <div class="bb-row bb-row--end">
        <button type="button" class="bb-btn bb-btn--quiet" onClick={props.onCancel}>
          {t('cancel')}
        </button>
        <button type="submit" class="bb-btn bb-btn--pen-solid">
          {t('strikeIt')}
        </button>
      </div>
    </form>
  );
}

export interface ToastState {
  message: string;
  action?: { label: string; run: () => void };
}

export function Toast({ toast, onDone }: { toast: ToastState | undefined; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(onDone, 6000);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div class="bb-toast" role="status">
      <span>{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.run();
            onDone();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}
