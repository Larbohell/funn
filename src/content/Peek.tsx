/**
 * "Forhåndsvis": one home's panel beside Finn's search results, so you can judge
 * it without leaving the list.
 *
 * Legal and courtesy line (see project notes): the listing's own page is read
 * only when the user asks for this home (a click, or Space on the focused
 * card), one page at a time, the same request as opening the listing. While
 * the panel stays open, the homes right before and after are read too (at most
 * two, cancelled when the user moves on or closes), so J and K are instant.
 * Nothing is fetched on hover, while the panel is closed or in the background,
 * and photos are shown from Finn's own image server, never stored.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { fetchListingPage } from '../lib/finn/fetch';
import type { ListingPage } from '../lib/finn/parse-listing';
import { markOpened, recordFacts } from '../lib/store';
import type { Photo, Settings, TrackedListing } from '../lib/types';
import { finnImage, safeImageUrl } from '../lib/sanitize';
import type { CardSlot } from './Cards';
import { finnTopInset, watchTopInset } from './finnChrome';
import { Panel } from './Panel';

/** Pages read in this tab, so going back and forth with J and K does not read them again. */
const pages = new Map<string, ListingPage | null>();
/** One read at a time. */
let queue: Promise<unknown> = Promise.resolve();
/** Wait this long after the user lands on a home, so holding J does not read every page it passes. */
const SETTLE_MS = 350;

export const PEEK_WIDTH = 480;
/** Show "getting the rest" only when it takes a while, so moving between homes does not flicker. */
const SLOW_MS = 700;

export function Peek(props: { slot: CardSlot; around: CardSlot[]; settings: Settings; listing: TrackedListing | undefined | null; onClose: () => void }) {
  const { slot } = props;
  const [page, setPage] = useState<ListingPage | null | undefined>(() => pages.get(slot.id));
  const [slow, setSlow] = useState(false);
  const place = usePlacement();

  useEffect(() => {
    let alive = true;
    const known = pages.get(slot.id);
    setPage(known);
    setSlow(false);
    if (props.settings.markSeen) markOpened(slot.id);
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (known) recordFacts(slot.id, known.facts, true);
    const ahead = () => timers.push(setTimeout(() => alive && readAhead(props.around, () => alive), SETTLE_MS));
    if (known !== undefined) {
      ahead();
      return () => {
        alive = false;
        timers.forEach(clearTimeout);
      };
    }
    const slowTimer = setTimeout(() => alive && setSlow(true), SLOW_MS);
    const timer = setTimeout(() => {
      queue = queue.then(async () => {
        if (!alive) return;
        const got = (await fetchListingPage(slot.ctx.url, slot.id, slot.ctx.kind)) ?? null;
        pages.set(slot.id, got);
        if (got) recordFacts(slot.id, got.facts, true);
        if (alive) setPage(got);
      });
      queue.then(() => alive && ahead());
    }, SETTLE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(slowTimer);
      timers.forEach(clearTimeout);
    };
  }, [slot.id]);

  // The next and previous homes' first photo, from the cards Finn already
  // shows, so the photo is there the moment you press J or K.
  useEffect(() => {
    for (const s of props.around) {
      const first = cardImages(s.article)[0];
      const src = first && finnImage(first.uri, 960);
      if (src) new Image().src = src;
    }
  }, [props.around.map((s) => s.id).join()]);

  // Mark the card that is open, so it is easy to find in the list.
  useEffect(() => {
    slot.article.setAttribute('data-bb-peek', '');
    return () => slot.article.removeAttribute('data-bb-peek');
  }, [slot.article]);

  // Until the listing's own page is read, show the photos the card already has,
  // so moving from home to home never blanks the panel.
  const cardPhotos = useMemo(() => cardImages(slot.article), [slot.article]);
  const facts = page ? { ...slot.ctx.facts, ...page.facts } : slot.ctx.facts;
  const gallery = page?.gallery.photos.length ? page.gallery : { photos: cardPhotos, floorPlans: page?.gallery.floorPlans ?? [] };
  return (
    <Panel
      ctx={{ ...slot.ctx, facts }}
      settings={props.settings}
      gallery={gallery}
      peek={{ onClose: props.onClose, style: place, loading: page === undefined && slow, failed: page === null, listing: props.listing }}
    />
  );
}

/**
 * While the quick look is open, read the pages of the homes right before and
 * after this one (at most two, one at a time), so J and K show them at once.
 * Stops as soon as the user moves on or closes the quick look.
 */
function readAhead(around: CardSlot[], alive: () => boolean) {
  for (const s of around) {
    if (pages.has(s.id)) continue;
    queue = queue.then(async () => {
      if (!alive() || pages.has(s.id)) return;
      const got = await fetchListingPage(s.ctx.url, s.id, s.ctx.kind);
      // A miss is not remembered, so landing on the home tries again.
      if (got) pages.set(s.id, got);
    });
  }
}

function cardImages(article: HTMLElement): Photo[] {
  const out: Photo[] = [];
  for (const img of article.querySelectorAll<HTMLImageElement>('img')) {
    if (/logo/i.test(img.alt)) continue;
    const uri = safeImageUrl(img.currentSrc || img.src)?.replace(/\/dynamic\/[a-z0-9]+\//i, '/dynamic/default/');
    if (uri && !out.some((p) => p.uri === uri)) out.push({ uri });
  }
  return out;
}

/**
 * Where the panel goes: it floats over Finn's filter column, with its right
 * edge just left of the results, so nothing on Finn's page moves or shrinks.
 * When there is not room beside the results, it floats over their right side.
 */
function usePlacement(): Record<string, string> {
  const [top, setTop] = useState(() => finnTopInset());
  const [box, setBox] = useState<{ left: number; width: number } | undefined>();
  useEffect(() => watchTopInset(setTop), []);
  useLayoutEffect(() => {
    const update = () => {
      const list = document.querySelector('.sf-result-list') ?? document.querySelector('article.sf-search-ad');
      const r = list?.getBoundingClientRect();
      if (!r || window.innerWidth < 1024) return setBox(undefined);
      // Over the filters, and over the left ad column when it needs the room
      // (overlap only: nothing of Finn's is hidden or moved).
      const right = r.left - 16;
      const width = Math.min(PEEK_WIDTH, right - 8);
      if (width < 360) return setBox(undefined);
      setBox(right - width >= 8 ? { left: right - width, width } : undefined);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const t = `${top + 12}px`;
  return box
    ? { top: t, bottom: '12px', left: `${box.left}px`, width: `${box.width}px` }
    : { top: t, bottom: '12px', right: '12px', width: `min(${PEEK_WIDTH}px, calc(100vw - 24px))` };
}
