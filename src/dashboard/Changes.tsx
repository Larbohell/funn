import { RefreshCw, TrendingDown, TrendingUp } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { listingUrl } from '../lib/finn/url';
import { date, kr } from '../lib/format';
import { t, type StringKey } from '../lib/i18n';
import { unseenChanges } from '../lib/recheck';
import { setSeenAt } from '../lib/store';
import type { ChangeEvent, Settings, TrackedListing } from '../lib/types';
import { useLastRecheck, useSeenAt } from '../ui/state';
import { WatchAsk } from '../ui/WatchAsk';
import { Toast, type ToastState } from '../ui/components';

const FIELD: Record<ChangeEvent['field'], StringKey> = {
  askingPrice: 'askingPrice',
  totalPrice: 'totalPrice',
  sharedCostMonthly: 'sharedCost',
  sharedDebt: 'sharedDebt',
  rentMonthly: 'rentLine',
  deposit: 'deposit',
  status: 'status',
};

const STATUS: Record<string, StringKey> = { active: 'statusActive', sold: 'statusSold', rented: 'statusRented', inactive: 'statusInactive' };

/** "What changed since you last looked", fed by the background re-checks. */
export function Changes({ book, settings }: { book: Map<string, TrackedListing>; settings: Settings }) {
  const seenAt = useSeenAt();
  const last = useLastRecheck();
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState<ToastState>();
  const done = <Toast toast={toast} onDone={() => setToast(undefined)} />;
  if (seenAt === undefined) return null;
  const items = unseenChanges(book.values(), seenAt);

  const checkNow = async () => {
    setChecking(true);
    try {
      await browser.runtime.sendMessage({ type: 'recheck-now' });
    } finally {
      setChecking(false);
    }
  };

  const status = (
    <span class="bb-check-status">
      {/* While the question above is unanswered, "off" would only repeat it. */}
      {last ? t('lastChecked', { date: date(last.at, true) }) : settings.autoCheck ? t('checkSoon') : settings.autoCheckAsked ? t('autoCheckOff') : null}
      <button type="button" class="bb-btn bb-btn--quiet bb-btn--small" onClick={checkNow} disabled={checking || book.size === 0}>
        <RefreshCw aria-hidden="true" class={checking ? 'bb-spin' : undefined} />
        {checking ? t('checking') : t('checkNow')}
      </button>
    </span>
  );

  // People who saved homes before the question existed are asked here once too.
  const ask = !settings.autoCheckAsked && [...book.values()].some((l) => !l.rejected) && (
    <div class="bb-changes-ask">
      <WatchAsk variant="band" onAnswered={(message) => setToast({ message })} />
    </div>
  );

  if (!items.length) {
    return book.size ? (
      <>
        {ask}
        <div class="bb-changes-bar">{status}</div>
        {done}
      </>
    ) : done;
  }

  return (
    <>
    {ask}
    {done}
    <section class="bb-news" aria-label={t('newSinceLast')}>
      <div class="bb-news-head">
        <h2 class="bb-serif">{t('newSinceLast')}</h2>
        {status}
      </div>
      <ul class="bb-news-list">
        {items.slice(0, 8).map(({ listing: l, change: c }) => {
          const down = typeof c.from === 'number' && typeof c.to === 'number' && c.to < c.from;
          const up = typeof c.from === 'number' && typeof c.to === 'number' && c.to > c.from;
          return (
            <li key={`${l.id}-${c.at}-${c.field}`} class={down ? 'is-down' : up ? 'is-up' : 'is-status'}>
              {down ? <TrendingDown aria-hidden="true" /> : up ? <TrendingUp aria-hidden="true" /> : <span class="bb-news-dot" aria-hidden="true" />}
              <a href={listingUrl(l.id, l.url)} target="_blank" rel="noopener" class="bb-serif bb-news-addr">
                {l.facts.address || l.facts.title || l.id}
              </a>
              <span class="bb-news-what">
                {c.field === 'status'
                  ? t(STATUS[String(c.to)] ?? 'statusInactive')
                  : `${t(FIELD[c.field])} ${kr(c.from as number)} → ${kr(c.to as number)}`}
              </span>
              <span class="bb-muted bb-small">{date(c.at, true)}</span>
            </li>
          );
        })}
      </ul>
      {items.length > 8 && <p class="bb-small bb-muted">{t('andMore', { n: items.length - 8 })}</p>}
      <button type="button" class="bb-btn bb-btn--quiet bb-btn--small bb-btn--outline" onClick={() => setSeenAt()}>
        {t('markSeen')}
      </button>
    </section>
    </>
  );
}
