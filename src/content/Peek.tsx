/**
 * "Kikk inn": one home's panel beside Finn's search results, so you can judge
 * it without leaving the list.
 *
 * Legal and courtesy line (see project notes): the listing's own page is read
 * only when the user asks for this home (a click, or Space on the focused
 * card), one page at a time, the same request as opening the listing. Nothing
 * is fetched ahead on hover or in the background, and photos are shown from
 * Finn's own image server, never stored.
 */
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { fetchListingPage } from '../lib/finn/fetch';
import type { ListingPage } from '../lib/finn/parse-listing';
import { markOpened, recordFacts } from '../lib/store';
import type { Settings } from '../lib/types';
import type { CardSlot } from './Cards';
import { finnTopInset, watchTopInset } from './finnChrome';
import { Panel } from './Panel';

/** Pages read in this tab, so going back and forth with J and K does not read them again. */
const pages = new Map<string, ListingPage | null>();
/** One read at a time. */
let queue: Promise<unknown> = Promise.resolve();
/** Wait this long after the user lands on a home, so holding J does not read every page it passes. */
const SETTLE_MS = 350;

export const PEEK_WIDTH = 400;

export function Peek(props: { slot: CardSlot; settings: Settings; onClose: () => void }) {
  const { slot } = props;
  const [page, setPage] = useState<ListingPage | null | undefined>(() => pages.get(slot.id));
  const place = usePlacement();

  useEffect(() => {
    let alive = true;
    const known = pages.get(slot.id);
    setPage(known);
    if (props.settings.markSeen) markOpened(slot.id);
    if (known !== undefined) return;
    const timer = setTimeout(() => {
      queue = queue.then(async () => {
        if (!alive) return;
        const got = (await fetchListingPage(slot.ctx.url, slot.id, slot.ctx.kind)) ?? null;
        pages.set(slot.id, got);
        if (got) recordFacts(slot.id, got.facts, true);
        if (alive) setPage(got);
      });
    }, SETTLE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [slot.id]);

  // Mark the card that is open, so it is easy to find in the list.
  useEffect(() => {
    slot.article.setAttribute('data-bb-peek', '');
    return () => slot.article.removeAttribute('data-bb-peek');
  }, [slot.article]);

  const facts = page ? { ...slot.ctx.facts, ...page.facts } : slot.ctx.facts;
  return (
    <Panel
      key={slot.id}
      ctx={{ ...slot.ctx, facts }}
      settings={props.settings}
      gallery={page?.gallery}
      peek={{ onClose: props.onClose, style: place, loading: page === undefined, failed: page === null }}
    />
  );
}

/**
 * Where the panel goes. On a wide page, Finn's filter column makes room: the
 * results grid gets a wider first column, the filters are hidden while the
 * panel is open and come back on close. Finn's ads and results stay where
 * they are. Elsewhere the panel floats over the right edge.
 */
function usePlacement(): Record<string, string> {
  const [top, setTop] = useState(() => finnTopInset());
  const [left, setLeft] = useState<number | undefined>();
  useEffect(() => watchTopInset(setTop), []);
  useLayoutEffect(() => {
    const room = makeRoom();
    const update = () => setLeft(room?.left());
    update();
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      room?.undo();
    };
  }, []);
  const t = `${top + 12}px`;
  return left != null
    ? { top: t, bottom: '12px', left: `${left}px`, width: `${PEEK_WIDTH}px` }
    : { top: t, bottom: '12px', right: '12px', width: `min(${PEEK_WIDTH}px, calc(100vw - 24px))` };
}

/** Finn's results grid: filters in the first column, results spanning the rest. */
function makeRoom(): { left: () => number | undefined; undo: () => void } | undefined {
  if (window.innerWidth < 1024) return undefined;
  const list = document.querySelector<HTMLElement>('.sf-result-list') ?? document.querySelector<HTMLElement>('article.sf-search-ad')?.parentElement ?? null;
  let grid: HTMLElement | null = list?.parentElement ?? null;
  while (grid && !(getComputedStyle(grid).display === 'grid' && getComputedStyle(grid).gridTemplateColumns.split(' ').length >= 3)) grid = grid.parentElement;
  if (!grid || !list) return undefined;
  const filters = [...grid.children].find((c) => !c.contains(list)) as HTMLElement | undefined;
  const results = [...grid.children].find((c) => c.contains(list)) as HTMLElement | undefined;
  if (!filters || !results) return undefined;
  const saved = { cols: grid.style.gridTemplateColumns, vis: filters.style.visibility, col: results.style.gridColumn };
  const g = grid;
  const apply = () => {
    g.style.gridTemplateColumns = `${PEEK_WIDTH}px minmax(0, 1fr)`;
    filters.style.visibility = 'hidden';
    results.style.gridColumn = '2';
  };
  apply();
  return {
    left: () => (g.isConnected ? g.getBoundingClientRect().left : undefined),
    undo: () => {
      g.style.gridTemplateColumns = saved.cols;
      filters.style.visibility = saved.vis;
      results.style.gridColumn = saved.col;
    },
  };
}
