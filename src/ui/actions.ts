/** User actions on a listing, shared by the panel, the cards and the dashboard. */
import { browser } from 'wxt/browser';
import { deleteListing, editListing, getListing, putListing, saveSettings, getSettings, type ListingContext } from '../lib/store';
import type { CostOverrides, Photo, PhotoPicks, TagDef, TrackedListing } from '../lib/types';

export const toggleTag = (ctx: ListingContext, tagId: string) =>
  editListing(ctx, (l) => ({
    ...l,
    tags: l.tags.includes(tagId) ? l.tags.filter((x) => x !== tagId) : [...l.tags, tagId],
  }));

export const setNote = (ctx: ListingContext, note: string) => editListing(ctx, (l) => ({ ...l, note }));

export const strike = (ctx: ListingContext, reason?: string) =>
  editListing(ctx, (l) => ({ ...l, rejected: { at: Date.now(), reason } }));

export const setStrikeReason = (ctx: ListingContext, reason: string) =>
  editListing(ctx, (l) => ({ ...l, rejected: { at: l.rejected?.at ?? Date.now(), reason: reason || undefined } }));

export const restore = (ctx: ListingContext) =>
  editListing(ctx, (l) => {
    const { rejected: _, ...rest } = l;
    return rest as TrackedListing;
  });

/**
 * Strikes a listing out and returns its undo. Undo puts things back as they
 * were: a home that wasn't in the book before leaves it again, instead of
 * staying behind as an empty entry.
 */
export async function strikeUndoable(ctx: ListingContext, reason?: string): Promise<() => Promise<unknown>> {
  const before = await getListing(ctx.id);
  await strike(ctx, reason);
  return () => (before ? restore(ctx) : deleteListing(ctx.id));
}

/** Merges cost overrides; an undefined value hands the number back to Finn. */
export const setOverrides = (ctx: ListingContext, patch: Partial<CostOverrides>) =>
  editListing(ctx, (l) => {
    const overrides: CostOverrides = { ...l.overrides };
    for (const [k, v] of Object.entries(patch) as [keyof CostOverrides, number | undefined][]) {
      if (v == null) delete overrides[k];
      else overrides[k] = v;
    }
    return { ...l, overrides };
  });

/* ---------------- Photo picks ---------------- */

const MAX_PINNED = 30;

function withPicks(l: TrackedListing, edit: (p: PhotoPicks) => PhotoPicks): TrackedListing {
  const next = edit(l.photos ?? { pinned: [], hidden: [] });
  const { photos: _, ...rest } = l;
  return next.pinned.length || next.hidden.length ? { ...rest, photos: next } : (rest as TrackedListing);
}

/** Pins a photo at the end of the user's pick; a hidden photo comes back. */
export const pinPhoto = (ctx: ListingContext, photo: Photo) =>
  editListing(ctx, (l) =>
    withPicks(l, (p) => ({
      pinned: p.pinned.some((x) => x.uri === photo.uri)
        ? p.pinned
        : [...p.pinned, { uri: photo.uri, ...(photo.caption ? { caption: photo.caption } : {}), ...(photo.w && photo.h ? { w: photo.w, h: photo.h } : {}) }].slice(0, MAX_PINNED),
      hidden: p.hidden.filter((u) => u !== photo.uri),
    })),
  );

export const unpinPhoto = (ctx: ListingContext, uri: string) =>
  editListing(ctx, (l) => withPicks(l, (p) => ({ ...p, pinned: p.pinned.filter((x) => x.uri !== uri) })));

/** Moves a pinned photo one place earlier (-1) or later (+1). */
export const movePinned = (ctx: ListingContext, uri: string, by: -1 | 1) =>
  editListing(ctx, (l) =>
    withPicks(l, (p) => {
      const i = p.pinned.findIndex((x) => x.uri === uri);
      const j = i + by;
      if (i < 0 || j < 0 || j >= p.pinned.length) return p;
      const pinned = [...p.pinned];
      [pinned[i], pinned[j]] = [pinned[j], pinned[i]];
      return { ...p, pinned };
    }),
  );

/** Hides a photo from the gallery; a pinned photo is unpinned first. */
export const hidePhoto = (ctx: ListingContext, uri: string) =>
  editListing(ctx, (l) =>
    withPicks(l, (p) => ({
      pinned: p.pinned.filter((x) => x.uri !== uri),
      hidden: p.hidden.includes(uri) ? p.hidden : [...p.hidden, uri].slice(-200),
    })),
  );

export const unhidePhoto = (ctx: ListingContext, uri: string) =>
  editListing(ctx, (l) => withPicks(l, (p) => ({ ...p, hidden: p.hidden.filter((u) => u !== uri) })));

/** "Skjul alle": hide every photo given in one go, so the user can bring back just a few. */
export const hidePhotos = (ctx: ListingContext, uris: string[]) =>
  editListing(ctx, (l) =>
    withPicks(l, (p) => {
      const drop = new Set(uris);
      return { pinned: p.pinned.filter((x) => !drop.has(x.uri)), hidden: [...p.hidden.filter((u) => !drop.has(u)), ...uris].slice(-200) };
    }),
  );

export const unhidePhotos = (ctx: ListingContext, uris: string[]) =>
  editListing(ctx, (l) => withPicks(l, (p) => ({ ...p, hidden: p.hidden.filter((u) => !uris.includes(u)) })));

/** The photo that stands for a home: the user's first pin, else Finn's first. */
export function coverImage(l: Pick<TrackedListing, 'photos' | 'facts'>): string | undefined {
  return l.photos?.pinned[0]?.uri ?? l.facts.imageUrl;
}

export async function createTag(tag: TagDef) {
  const s = await getSettings();
  await saveSettings({ tags: [...s.tags, tag] });
}

export const removeFromBook = (id: string) => deleteListing(id);

/** Puts a listing back exactly as it was (undo for removal). */
export const putBack = (listing: TrackedListing) => putListing(listing);

export function ctxOf(l: TrackedListing): ListingContext {
  return { id: l.id, kind: l.kind, url: l.url, facts: l.facts };
}

export function openDashboard(hash = '') {
  return browser.runtime.sendMessage({ type: 'open-dashboard', hash });
}

/**
 * Remembers that the user put these viewings in their calendar (so the
 * viewing plan can say so). Adds the home to the book if it isn't there:
 * a home worth a viewing is worth keeping track of.
 */
export const markInCalendar = (ctx: ListingContext, starts: string[]) =>
  editListing(ctx, (l) => {
    const at = new Set((l.calendar ?? []).map((s) => new Date(s).getTime()));
    const add = starts.filter((s) => !at.has(new Date(s).getTime()));
    // Forget viewings long gone so the list stays short.
    const recent = (l.calendar ?? []).filter((s) => new Date(s).getTime() > Date.now() - 30 * 24 * 60 * 60 * 1000);
    return { ...l, calendar: [...recent, ...add].slice(-20) };
  });
