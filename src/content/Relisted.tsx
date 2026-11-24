/**
 * "You have seen this home before": shown in the listing panel when this
 * listing is a relisting of a home in the book (see lib/relisting.ts), and,
 * once the notes are moved over, a short record of the earlier listing.
 */
import { History } from 'lucide-preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { kr, monthYear } from '../lib/format';
import { t } from '../lib/i18n';
import { confirmMatch, dismissMatch, fillIds, findRelisted, getConfirmed, getDismissed, indexKeys, moveIntoRelisted, needsIdLookup, priceField, RELIST_INDEX_KEY, type RelistIndex } from '../lib/relisting';
import { fetchListingFacts } from '../lib/finn/fetch';
import { listingUrl } from '../lib/finn/url';
import { getListings, subscribe, type ListingContext } from '../lib/store';
import type { ListingFacts, ListingKind, TrackedListing } from '../lib/types';
import type { ToastState } from '../ui/components';
import { useAllListings, useListingsFor } from '../ui/state';

/** "240 000 kr lower than last time", in green; higher in red pen. */
export function PriceDelta({ then, now }: { then?: number; now?: number }) {
  if (then == null || now == null || then === now) return null;
  const lower = now < then;
  return (
    <span class={`bb-relist-delta bb-relist-delta--${lower ? 'down' : 'up'}`}>
      {t(lower ? 'relistLower' : 'relistHigher', { amount: kr(Math.abs(now - then)) })}
    </span>
  );
}

/** A sentence with {then}/{now} amounts that never break inside a number. */
function Amounts({ text, values }: { text: string; values: Record<string, number> }) {
  const parts = text.split(/(\{\w+\})/);
  return (
    <>
      {parts.map((p, i) => {
        const key = p.match(/^\{(\w+)\}$/)?.[1];
        return key && key in values ? (
          <span key={i} class="bb-nowrap">
            {kr(values[key])}
          </span>
        ) : (
          p
        );
      })}
    </>
  );
}

function useDismissed(id: string): string[] | undefined {
  const [list, set] = useState<string[]>();
  useEffect(() => {
    let alive = true;
    const read = () => getDismissed().then((d) => alive && set(d[id] ?? []));
    read();
    const off = subscribe(() => read());
    return () => {
      alive = false;
      off();
    };
  }, [id]);
  return list;
}

/**
 * The homes in the book at this listing's street address or with one of its
 * matrikkel numbers, kept live. Reads the index the background keeps rather
 * than the whole book; falls back to the whole book before that index exists.
 */
function useSameAddress(id: string, facts: ListingFacts): Map<string, TrackedListing> | undefined {
  const [ids, setIds] = useState<string[] | 'all'>();
  const keys = indexKeys(facts).join('|');
  useEffect(() => {
    let alive = true;
    browser.storage.local.get(RELIST_INDEX_KEY).then((r) => {
      if (!alive) return;
      const index = r[RELIST_INDEX_KEY] as RelistIndex | undefined;
      if (!index || typeof index !== 'object') return setIds('all');
      const found = new Set<string>();
      for (const k of keys ? keys.split('|') : []) for (const x of index[k] ?? []) if (x !== id) found.add(x);
      setIds([...found]);
    });
    return () => {
      alive = false;
    };
  }, [id, keys]);
  const some = useListingsFor(Array.isArray(ids) ? ids : []);
  const all = useAllListings(ids === 'all');
  if (ids === undefined) return undefined;
  return ids === 'all' ? all : some;
}

/** Reads an earlier home's own Finn page, for its matrikkel and case number. */
const readEarlier = (l: TrackedListing) => fetchListingFacts(listingUrl(l.id, l.url), l.id, l.kind);

export function Relisted(props: {
  ctx: ListingContext;
  listing: TrackedListing | undefined;
  facts: ListingFacts;
  onToast: (t: ToastState) => void;
}) {
  const { ctx, listing, facts } = props;
  const book = useSameAddress(ctx.id, facts);
  const dismissed = useDismissed(ctx.id);
  const match = useMemo(
    () => (book && dismissed ? findRelisted({ id: ctx.id, kind: ctx.kind, facts }, book.values(), dismissed) : undefined),
    [book, dismissed, ctx.id, facts],
  );
  // Remember a confirmed match, so search cards can show it.
  useEffect(() => {
    if (match) void confirmMatch(ctx.id, match.id);
  }, [ctx.id, match?.id]);
  // Earlier homes saved before we kept IDs: read their IDs once (at most two, one at a time).
  const lookup = useMemo(
    () => (book && dismissed && !match ? needsIdLookup({ id: ctx.id, kind: ctx.kind, facts }, book.values(), dismissed).slice(0, 2) : []),
    [book, dismissed, match, ctx.id, facts],
  );
  const lookupIds = lookup.map((l) => l.id).join(',');
  useEffect(() => {
    if (!lookup.length) return;
    let alive = true;
    (async () => {
      for (const l of lookup) if (alive) await fillIds(l, readEarlier);
    })();
    return () => {
      alive = false;
    };
  }, [lookupIds]);

  if (match) return <Match ctx={ctx} facts={facts} previous={match} onToast={props.onToast} />;
  const earlier = listing?.previous?.[listing.previous.length - 1];
  if (!earlier) return null;
  const first = listing!.previous![0];
  const field = priceField(ctx.kind);
  return (
    <section class="bb-p-sec bb-relist" aria-label={t('relistTitle')}>
      <p class="bb-relist-line">
        <History aria-hidden="true" />
        <span>{t('relistedFrom', { month: monthYear(first.addedAt) })}</span>
      </p>
      {earlier.price != null && (
        <p class="bb-relist-sub bb-num">
          <Amounts text={t(ctx.kind === 'rent' ? 'relistedRent' : 'relistedPrice')} values={{ then: earlier.price }} />
          <PriceDelta then={earlier.price} now={facts[field]} />
        </p>
      )}
      {earlier.rejected && (
        <p class="bb-relist-sub">
          {t('relistedRuledOut')}
          {earlier.rejected.reason ? (
            <>
              : <span class="bb-pen-reason">{earlier.rejected.reason}</span>
            </>
          ) : (
            '.'
          )}
        </p>
      )}
      <a class="bb-link bb-small" href={`https://www.finn.no/${earlier.id}`}>
        {t('relistOldAd')}
      </a>
    </section>
  );
}

function Match(props: { ctx: ListingContext; facts: ListingFacts; previous: TrackedListing; onToast: (t: ToastState) => void }) {
  const { ctx, facts, previous } = props;
  const [busy, setBusy] = useState(false);
  const field = priceField(ctx.kind);
  const then = previous.facts[field];
  const now = facts[field];
  const note = previous.note.trim();

  return (
    <section class="bb-p-sec bb-relist" aria-label={t('relistTitle')}>
      <h3 class="bb-h bb-relist-title">
        <History aria-hidden="true" />
        {t('relistTitle')}
      </h3>
      <p class="bb-relist-line">
        {t(previous.rejected ? 'relistRuledOut' : 'relistFollowed', { month: monthYear(previous.addedAt) })}
        {previous.rejected?.reason && (
          <>
            {' '}
            {t('relistReason')}{' '}
            <span class="bb-pen-reason">{previous.rejected.reason}</span>
          </>
        )}
      </p>
      {then != null && now != null && (
        <p class="bb-relist-sub bb-num">
          <Amounts text={t(ctx.kind === 'rent' ? 'relistRent' : 'relistPrice')} values={{ then, now }} />
          <PriceDelta then={then} now={now} />
        </p>
      )}
      {note && (
        <figure class="bb-relist-note">
          <figcaption class="bb-small bb-muted">{t('relistYourNote')}</figcaption>
          <p>{note.length > 220 ? `${note.slice(0, 219).replace(/\s+\S*$/, '')} …` : note}</p>
        </figure>
      )}
      <div class="bb-relist-acts">
        <button
          type="button"
          class="bb-btn bb-btn--primary bb-btn--small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const undo = await moveIntoRelisted(ctx, previous.id);
            props.onToast({ message: t('relistMoved'), action: { label: t('undo'), run: undo } });
          }}
        >
          {t('relistMove')}
        </button>
      </div>
      <p class="bb-relist-more bb-small">
        <a class="bb-link" href={`https://www.finn.no/${previous.id}`}>
          {t('relistOldAd')}
        </a>
        <button type="button" class="bb-link bb-link--quiet" onClick={() => dismissMatch(ctx.id, previous.id)}>
          {t('relistNotSame')}
        </button>
      </p>
    </section>
  );
}

/** One line on a search card for a home seen under an earlier listing. */
export function CardRelisted({ previous, kind, facts }: { previous: TrackedListing; kind: ListingKind; facts: ListingFacts }) {
  const field = priceField(kind);
  return (
    <span class="bb-card-relist" data-bb-tip={previous.note || undefined}>
      <History aria-hidden="true" />
      <span>{t(previous.rejected ? 'cardRuledOutBefore' : 'cardFollowedBefore')}</span>
      <PriceDelta then={previous.facts[field]} now={facts[field]} />
    </span>
  );
}

/**
 * For search pages: the earlier listing each unfollowed card is a relisting
 * of. Cards carry no matrikkel, so only matches the listing page confirmed by
 * hard IDs are shown (relistConfirmed), and only the homes those name are
 * read, never the whole book. Not live; a card the user acts on joins the
 * book and shows its own controls instead.
 */
export function useRelistedFor(slots: { id: string; ctx: ListingContext }[], book: Map<string, TrackedListing> | undefined): Map<string, TrackedListing> {
  const [base, setBase] = useState<{ confirmed: Record<string, string>; dismissed: Record<string, string[]> }>();
  const [homes, setHomes] = useState<Map<string, TrackedListing>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    let alive = true;
    Promise.all([getConfirmed(), getDismissed()]).then(([confirmed, dismissed]) => {
      if (alive) setBase({ confirmed, dismissed });
    });
    return () => {
      alive = false;
    };
  }, []);
  // Read the earlier homes named for the cards on screen.
  useEffect(() => {
    if (!base) return;
    let alive = true;
    const want: string[] = [];
    for (const s of slots) {
      const prev = base.confirmed[s.id];
      if (prev && !asked.current.has(prev)) want.push(prev);
    }
    for (const id of want) asked.current.add(id);
    if (!want.length) return;
    getListings(want).then((got) => {
      if (alive && got.size) setHomes((prev) => new Map([...prev, ...got]));
    });
    return () => {
      alive = false;
    };
  }, [base, slots]);
  return useMemo(() => {
    const out = new Map<string, TrackedListing>();
    if (!base || !book || !homes.size) return out;
    for (const s of slots) {
      if (book.has(s.id)) continue;
      const prevId = base.confirmed[s.id];
      const prev = prevId ? homes.get(prevId) : undefined;
      if (!prev || prev.kind !== s.ctx.kind || base.dismissed[s.id]?.includes(prev.id)) continue;
      out.set(s.id, prev);
    }
    return out;
  }, [base, homes, book, slots]);
}
