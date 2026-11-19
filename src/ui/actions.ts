/** User actions on a listing, shared by the panel, the cards and the dashboard. */
import { browser } from 'wxt/browser';
import { deleteListing, editListing, getListing, putListing, saveSettings, getSettings, type ListingContext } from '../lib/store';
import type { CostOverrides, TagDef, TrackedListing } from '../lib/types';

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
