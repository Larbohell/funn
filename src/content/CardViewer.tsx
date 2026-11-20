/**
 * The full photo viewer, opened from a search card's photo (CardPhotos.tsx).
 * It opens at once on the photo the card shows; the rest of the home's
 * photos come from its listing page, read now if no arrow press or quick
 * look has read it yet (the user asked for this home's photos).
 */
import { useEffect, useState } from 'preact/hooks';
import type { Gallery } from '../lib/finn/media';
import { t } from '../lib/i18n';
import type { TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { GalleryDialog, type PhotoActions } from '../ui/Gallery';
import type { CardSlot } from './Cards';
import { readCardPage } from './CardPhotos';
import { holdKeys } from './keys';
import { pages } from './pages';

export function CardViewer(props: { slot: CardSlot; open: string | undefined; listing: TrackedListing | undefined; onClose: () => void }) {
  const { slot } = props;
  const [gallery, setGallery] = useState<Gallery>(() => {
    const known = pages.get(slot.id);
    if (known?.gallery.photos.length) return known.gallery;
    return { photos: props.open ? [{ uri: props.open }] : [], floorPlans: [] };
  });
  // While the viewer is open its keys are its own, not the list's.
  useEffect(() => holdKeys(), []);
  useEffect(() => {
    if (pages.get(slot.id)) return;
    let alive = true;
    readCardPage(slot).then((page) => {
      if (alive && page?.gallery.photos.length) setGallery(page.gallery);
    });
    return () => {
      alive = false;
    };
  }, [slot.id]);
  const all = gallery.photos;
  const actions: PhotoActions = {
    pin: (p) => act.pinPhoto(slot.ctx, p),
    unpin: (uri) => act.unpinPhoto(slot.ctx, uri),
    move: (uri, by) => act.movePinned(slot.ctx, uri, by),
    hide: (uri) => act.hidePhoto(slot.ctx, uri, all),
    unhide: (uri) => act.unhidePhoto(slot.ctx, uri, all),
    hideMany: (uris) => act.hidePhotos(slot.ctx, uris, all),
    unhideMany: (uris) => act.unhidePhotos(slot.ctx, uris, all),
  };
  const facts = slot.ctx.facts;
  return (
    <GalleryDialog
      gallery={gallery}
      picks={props.listing?.photos}
      title={t('photosOf', { address: facts.address || facts.title || t('thisHome') })}
      tab="photos"
      open={props.open}
      actions={actions}
      onClose={props.onClose}
    />
  );
}
