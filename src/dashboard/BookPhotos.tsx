/**
 * A home's photos opened from the book (Homes, Viewings, Compare): a click on
 * any listing picture opens the same photo viewer as on Finn, on that photo.
 *
 * The book keeps only the cover, the user's pinned photos and floor plans,
 * so those show at once while the listing's full photo list is read from
 * Finn's page (the same request the background re-check makes). If Finn
 * can't be reached, the viewer keeps what the book has.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { fetchListingPage } from '../lib/finn/fetch';
import { photoKey, type Gallery } from '../lib/finn/media';
import { listingUrl } from '../lib/finn/url';
import { t } from '../lib/i18n';
import { safeImageUrl } from '../lib/sanitize';
import type { Photo, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { GalleryDialog, type PhotoActions } from '../ui/Gallery';
import { useListing } from '../ui/state';
import { getListing as getListingNow } from '../lib/store';

/** Full galleries read this session, by finnkode. */
const fetched = new Map<string, Gallery>();

function fromBook(l: TrackedListing): Gallery {
  const plans = l.facts.floorPlans ?? [];
  const planKeys = new Set(plans.map((p) => p.uri));
  const photos: Photo[] = [...(l.photos?.pinned ?? []).filter((p) => !planKeys.has(p.uri))];
  for (const u of [l.facts.imageUrl, l.photos?.fallback?.uri]) {
    const c = safeImageUrl(u);
    if (c && !photos.some((p) => p.uri === photoKey(c))) photos.push({ uri: photoKey(c) });
  }
  return { photos, floorPlans: plans };
}

/** The key of the picture the book shows for a home. */
export function coverKey(l: TrackedListing): string | undefined {
  const c = safeImageUrl(act.coverImage(l));
  return c && photoKey(c);
}

function BookGallery(props: { listing: TrackedListing; open?: string; onClose: () => void }) {
  const live = useListing(props.listing.id) ?? props.listing;
  const [gallery, setGallery] = useState<Gallery>(() => fetched.get(live.id) ?? fromBook(live));
  useEffect(() => {
    if (fetched.has(live.id)) return;
    let alive = true;
    fetchListingPage(listingUrl(live.id, live.url), live.id, live.kind, { dom: false }).then((page) => {
      const g = page?.gallery;
      if (!g || (!g.photos.length && !g.floorPlans.length)) return;
      fetched.set(live.id, g);
      if (alive) setGallery(g);
      // A photo may have been hidden before Finn's list arrived.
      void getListingNow(live.id).then((cur) => {
        const fb = cur?.photos?.hidden.length ? cur.photos.fallback?.uri : undefined;
        const want = cur?.photos?.hidden.length ? g.photos.find((p) => !cur.photos!.hidden.includes(p.uri))?.uri : undefined;
        if (cur && want !== fb) act.refreshFallback(act.ctxOf(cur), g.photos);
      });
    });
    return () => {
      alive = false;
    };
  }, [live.id]);

  const ctx = act.ctxOf(live);
  // Only Finn's full list says which photo comes first; the book's own few don't.
  // Until it arrives (or if Finn can't be read), the book's own few photos
  // in their order are better than nothing.
  const fullList = fetched.get(live.id)?.photos ?? gallery.photos;
  const actions: PhotoActions = {
    pin: (p) => act.pinPhoto(ctx, p),
    unpin: (uri) => act.unpinPhoto(ctx, uri),
    move: (uri, by) => act.movePinned(ctx, uri, by),
    hide: (uri) => act.hidePhoto(ctx, uri, fullList),
    unhide: (uri) => act.unhidePhoto(ctx, uri, fullList),
    hideMany: (uris) => act.hidePhotos(ctx, uris, fullList),
    unhideMany: (uris) => act.unhidePhotos(ctx, uris, fullList),
  };
  // A cover the user hid isn't in the viewer's run of photos: open the grid instead.
  const wanted = props.open ?? coverKey(live);
  const open = wanted && !live.photos?.hidden.includes(wanted) ? wanted : undefined;
  const isPlan = !!open && gallery.floorPlans.some((p) => p.uri === open) && !gallery.photos.some((p) => p.uri === open);
  return (
    <GalleryDialog
      gallery={gallery}
      picks={live.photos}
      title={t('photosOf', { address: live.facts.address || live.facts.title || live.id })}
      tab={isPlan ? 'plans' : 'photos'}
      open={open}
      actions={actions}
      onClose={props.onClose}
    />
  );
}

// One gallery for the whole book, opened from any view without passing
// callbacks through every row (Homes rows are memoised).
let opener: ((l: TrackedListing, uri?: string) => void) | undefined;

/** Opens a home's photos, on `uri` if given, else on its cover. */
export function showBookPhotos(l: TrackedListing, uri?: string) {
  opener?.(l, uri);
}

/** Mounted once in the book; renders the open gallery. */
export function BookPhotosHost() {
  const [state, setState] = useState<{ l: TrackedListing; uri?: string }>();
  useEffect(() => {
    opener = (l, uri) => setState({ l, uri });
    return () => {
      opener = undefined;
    };
  }, []);
  return state ? <BookGallery key={state.l.id} listing={state.l} open={state.uri} onClose={() => setState(undefined)} /> : null;
}

/** A listing picture as a button that opens the photos. */
export function PhotoButton(props: { listing: TrackedListing; uri?: string; class?: string; children: ComponentChildren }) {
  const l = props.listing;
  return (
    <button
      type="button"
      class={`bb-photo-open ${props.class ?? ''}`}
      aria-label={t('photosOf', { address: l.facts.address || l.facts.title || l.id })}
      data-bb-tip={t('photosOf', { address: l.facts.address || l.facts.title || l.id })}
      onClick={() => showBookPhotos(l, props.uri)}
    >
      {props.children}
    </button>
  );
}
