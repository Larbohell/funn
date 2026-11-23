/**
 * Asked once, on the first search card Finn draws with two small photos side
 * by side: keep it that way, or show one big photo like the other cards?
 * Both are shown with that home's own photos, and a click on one is the
 * answer (Settings.twinPhotos). Closing it keeps Finn's way. Either way it is
 * never asked again; the choice can be changed in Settings.
 *
 * Floats under the card's photos and follows the card as the page scrolls;
 * nothing of Finn's moves.
 */
import { ChevronLeft, ChevronRight, X } from 'lucide-preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import iconSvg from '../../assets/icon.svg?raw';
import { BRAND } from '../brand';
import { t } from '../lib/i18n';
import { safeImageUrl } from '../lib/sanitize';
import { saveSettings } from '../lib/store';
import { openDashboard } from '../ui/actions';
import { PHOTO_BOX } from '../lib/wide';
import { srcsetFor } from './CardPhotos';
import type { CardSlot } from './Cards';

const WIDTH = 560;
const GAP = 10;

/** The card's photo boxes, and the photos in them as Finn shows them now. */
function photosOf(article: HTMLElement): { boxes: HTMLElement[]; srcs: string[] } {
  const boxes = [...article.querySelectorAll<HTMLElement>(PHOTO_BOX)];
  const srcs = boxes
    .map((b) => b.querySelector('img'))
    .map((i) => safeImageUrl(i?.currentSrc || i?.src || '') ?? '')
    .filter(Boolean);
  return { boxes, srcs };
}

/** The first two-photo card that is well in view, kept while any of it stays in view. */
function useTarget(slots: CardSlot[], paused: boolean): CardSlot | undefined {
  const [target, setTarget] = useState<CardSlot>();
  // The slot list is a new array on every render: watch again only when the cards change.
  const key = slots.map((s) => s.id).join(' ');
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  useEffect(() => {
    const slots = slotsRef.current;
    if (paused) return;
    const twins = slots.filter((s) => s.article.isConnected && s.article.querySelectorAll(PHOTO_BOX).length > 1 && s.article.offsetParent !== null);
    if (!twins.length) return;
    const byBox = new Map(twins.map((s) => [s.article.querySelector(PHOTO_BOX)!, s]));
    const seen = new Map<Element, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e.intersectionRatio);
        setTarget((cur) => {
          if (cur && (seen.get(cur.article.querySelector(PHOTO_BOX)!) ?? 1) > 0) return cur;
          const next = twins.find((s) => (seen.get(s.article.querySelector(PHOTO_BOX)!) ?? 0) >= 0.9);
          return next;
        });
      },
      { threshold: [0, 0.9] },
    );
    for (const box of byBox.keys()) io.observe(box);
    return () => io.disconnect();
  }, [key, paused]);
  return paused ? undefined : target;
}

export function TwinAsk(props: { slots: CardSlot[]; paused: boolean }) {
  const slot = useTarget(props.slots, props.paused);
  if (!slot) return null;
  return <Ask key={slot.id} slot={slot} />;
}

function Ask({ slot }: { slot: CardSlot }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; above: boolean }>();
  const [{ srcs }] = useState(() => photosOf(slot.article));

  const place = () => {
    const el = ref.current;
    const { boxes } = photosOf(slot.article);
    if (!el || !boxes.length) return;
    const first = boxes[0].getBoundingClientRect();
    const last = boxes[boxes.length - 1].getBoundingClientRect();
    const card = slot.article.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.max(8, Math.min(card.left + (card.width - width) / 2, window.innerWidth - width - 8));
    const h = el.offsetHeight;
    const bottom = Math.max(first.bottom, last.bottom);
    let top = bottom + GAP;
    let above = false;
    if (top + h > window.innerHeight - 8 && first.top - GAP - h >= 8) {
      top = first.top - GAP - h;
      above = true;
    }
    setPos({ top, left, width, above });
  };
  useLayoutEffect(place, []);
  useEffect(() => {
    const on = () => place();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);

  if (srcs.length < 2) return null;
  const answer = (v: 'two' | 'one') => saveSettings({ twinPhotos: v });
  const big = srcsetFor(srcs[0]);
  return (
    <div
      ref={ref}
      class={`bb-twin${pos?.above ? ' bb-twin--above' : ''}`}
      role="dialog"
      aria-labelledby="bb-twin-title"
      data-bb-twin-ask=""
      style={pos ? { top: `${pos.top}px`, left: `${pos.left}px`, width: `${pos.width}px` } : { opacity: 0, top: 0, left: 0, width: `${WIDTH}px` }}
    >
      <div class="bb-twin-head">
        <span class="bb-funn-brand">
          <span class="bb-funn-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg }} />
          {BRAND.name}
        </span>
        <button type="button" class="bb-icon-btn" aria-label={t('twinKeep')} data-bb-twin="close" onClick={() => answer('two')}>
          <X />
        </button>
      </div>
      <h2 id="bb-twin-title" class="bb-twin-title">
        {t('twinTitle')}
      </h2>
      <p class="bb-twin-text">
        {t('twinText', { app: BRAND.name })} {t('twinArrows', { app: BRAND.name })}
      </p>
      <div class="bb-twin-choices">
        <button type="button" class="bb-twin-choice" data-bb-twin="two" onClick={() => answer('two')}>
          <span class="bb-twin-card" aria-hidden="true">
            <span class="bb-twin-pair">
              <img src={srcs[0]} alt="" />
              <img src={srcs[1]} alt="" />
            </span>
            <span class="bb-twin-lines" />
          </span>
          <span class="bb-twin-name">{t('twinOriginal')}</span>
          <span class="bb-twin-what">{t('twinOriginalWhat')}</span>
        </button>
        <button type="button" class="bb-twin-choice" data-bb-twin="one" onClick={() => answer('one')}>
          <span class="bb-twin-card" aria-hidden="true">
            <span class="bb-twin-photo">
              <img class="bb-twin-big" src={srcs[0]} srcset={big} sizes="260px" alt="" />
              {/* The arrows the card gets, so it's clear no photo is lost. */}
              <span class="bb-twin-arrow bb-twin-arrow--prev"><ChevronLeft /></span>
              <span class="bb-twin-arrow bb-twin-arrow--next"><ChevronRight /></span>
            </span>
            <span class="bb-twin-lines" />
          </span>
          <span class="bb-twin-name">{t('twinOurs', { app: BRAND.name })}</span>
          <span class="bb-twin-what">{t('twinOursWhat')}</span>
        </button>
      </div>
      <p class="bb-twin-foot">
        {t('twinFoot')}
        <a
          class="bb-link"
          href="#settings"
          data-bb-twin="settings"
          onClick={(e) => {
            e.preventDefault();
            openDashboard('settings');
          }}
        >
          {t('twinFootLink')}
        </a>
        .
      </p>
    </div>
  );
}
