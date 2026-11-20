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
import { dismissMatch, findRelisted, getDismissed, moveIntoRelisted, normalizeAddress, priceField, RELIST_INDEX_KEY, type RelistIndex } from '../lib/relisting';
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
 * The homes in the book at this listing's street address, kept live. Reads
 * the address index the background keeps rather than the whole book; falls
 * back to the whole book before that index exists.
 */
function useSameAddress(id: string, facts: ListingFacts): Map<string, TrackedListing> | undefined {
  const [ids, setIds] = useState<string[] | 'all'>();
  const address = normalizeAddress(facts.address);
  useEffect(() => {
    let alive = true;
    browser.storage.local.get(RELIST_INDEX_KEY).then((r) => {
      if (!alive) return;
      const index = r[RELIST_INDEX_KEY] as RelistIndex | undefined;
      if (!index || typeof index !== 'object') return setIds('all');
      setIds(((address && index[address]) || []).filter((x) => x !== id));
    });
    return () => {
      alive = false;
    };
  }, [id, address]);
  const some = useListingsFor(Array.isArray(ids) ? ids : []);
  const all = useAllListings(ids === 'all');
  if (ids === undefined) return undefined;
  return ids === 'all' ? all : some;
}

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
 * of. A relisting always has the same street address, so this reads the small
 * address index the background keeps and then only the homes at the cards'
 * addresses, never the whole book. Not live; a card the user acts on joins
 * the book and shows its own controls instead.
 */
export function useRelistedFor(slots: { id: string; ctx: ListingContext }[], book: Map<string, TrackedListing> | undefined): Map<string, TrackedListing> {
  const [base, setBase] = useState<{ index: RelistIndex | undefined; dismissed: Record<string, string[]> }>();
  const [homes, setHomes] = useState<Map<string, TrackedListing>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    let alive = true;
    Promise.all([browser.storage.local.get(RELIST_INDEX_KEY), getDismissed()]).then(([r, dismissed]) => {
      const index = r[RELIST_INDEX_KEY];
      if (alive) setBase({ index: index && typeof index === 'object' ? (index as RelistIndex) : undefined, dismissed });
    });
    return () => {
      alive = false;
    };
  }, []);
  // Fetch the homes that share an address with a card on screen.
  useEffect(() => {
    if (!base) return;
    let alive = true;
    const load = async (): Promise<Map<string, TrackedListing>> => {
      if (!base.index) {
        // Before the background has written the index (right after an update).
        if (asked.current.has('*')) return new Map();
        asked.current.add('*');
        return getListings(); // whole book: once, before the index exists
      }
      const want: string[] = [];
      for (const s of slots) {
        const a = normalizeAddress(s.ctx.facts.address);
        for (const id of (a && base.index[a]) || []) if (id !== s.id && !asked.current.has(id)) want.push(id);
      }
      for (const id of want) asked.current.add(id);
      return want.length ? getListings(want) : new Map();
    };
    load().then((got) => {
      if (alive && got.size) setHomes((prev) => new Map([...prev, ...got]));
    });
    return () => {
      alive = false;
    };
  }, [base, slots]);
  return useMemo(() => {
    const out = new Map<string, TrackedListing>();
    if (!base || !book || !homes.size) return out;
    const byAddress = new Map<string, TrackedListing[]>();
    for (const l of homes.values()) {
      const a = normalizeAddress(l.facts.address);
      if (a) byAddress.set(a, [...(byAddress.get(a) ?? []), l]);
    }
    for (const s of slots) {
      if (book.has(s.id)) continue;
      const same = byAddress.get(normalizeAddress(s.ctx.facts.address) ?? '');
      if (!same) continue;
      const prev = findRelisted({ id: s.id, kind: s.ctx.kind, facts: s.ctx.facts }, same, base.dismissed[s.id]);
      if (prev) out.set(s.id, prev);
    }
    return out;
  }, [base, homes, book, slots]);
}
