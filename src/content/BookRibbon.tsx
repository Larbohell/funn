/**
 * The way into the overview from a search page: the same Funn ribbon that
 * hangs on a listing page with the panel tucked away, here with the number
 * of homes the user has saved. A click opens the overview, the same as the
 * toolbar button, which many people never pin.
 *
 * It hangs from under Finn's top bar in the margin right of the results
 * (over the right-hand ad column, which may be overlapped; nothing there is
 * hidden). In a window too narrow for that margin it stays away, so it never
 * covers a result.
 */
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { BRAND } from '../brand';
import { t, tn } from '../lib/i18n';
import { SAVED_COUNT_KEY } from '../lib/savedCount';
import { openDashboard } from '../ui/actions';
import { finnTopInset, resultsBox, watchTopInset } from './finnChrome';


const WIDTH = 38;
const RIGHT = 18;
/** Clear space wanted between the results and the ribbon. */
const CLEAR = 12;

export function BookRibbon(props: { cards: number }) {
  const top = useTop();
  const room = useRoom(props.cards);
  const count = useSavedCount();
  if (!room || count === undefined) return null;
  return (
    <button
      type="button"
      class="bb-ribbon bb-ribbon--book"
      style={{ top: `${top}px` }}
      aria-label={`${t('openBook')}. ${count ? tn('savedHomesOne', 'savedHomesMany', count) : ''}`.replace(/\. $/, '')}
      data-bb-tip-title={t('openBook')}
      data-bb-tip={count === 1 ? t('tipBookRibbonOne') : count ? t('tipBookRibbon', { n: count }) : t('tipBookRibbonEmpty')}
      onClick={() => openDashboard()}
    >
      <span class="bb-ribbon-word">{BRAND.name}</span>
      {count > 0 && <span class="bb-ribbon-count bb-num">{count > 999 ? '999+' : count}</span>}
    </button>
  );
}

function useTop(): number {
  const [top, setTop] = useState(() => finnTopInset());
  useEffect(() => watchTopInset(setTop), []);
  return top;
}

/** Whether the margin right of the results is wide enough for the ribbon. */
function useRoom(cards: number): boolean {
  const [room, setRoom] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = resultsBox();
        setRoom(!!r && window.innerWidth - r.right >= WIDTH + RIGHT + CLEAR);
      });
    };
    update();
    // Finn may still be laying out the results when we arrive.
    const timers = [500, 1500, 4000].map((ms) => setTimeout(update, ms));
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', update);
    };
    // Again whenever Finn draws a different number of results: on a slow
    // page the result list can arrive after the timers.
  }, [cards]);
  return room;
}

function useSavedCount(): number | undefined {
  const [n, setN] = useState<number>();
  useEffect(() => {
    let alive = true;
    const read = (v: unknown) => alive && setN(typeof v === 'number' && v >= 0 ? v : 0);
    browser.storage.local.get(SAVED_COUNT_KEY).then((r) => read(r[SAVED_COUNT_KEY]), () => read(0));
    const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && SAVED_COUNT_KEY in changes) read(changes[SAVED_COUNT_KEY].newValue);
    };
    browser.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      browser.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return n;
}
