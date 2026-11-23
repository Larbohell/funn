import { listingUrl } from '../lib/finn/url';
import { finnImage, safeLinkUrl } from '../lib/sanitize';
import { ArrowDown, ArrowUp, CalendarDays, ExternalLink, FileText, House, KeyRound, List, MapIcon, Plus, Search, Trash2, Undo2, X } from 'lucide-preact';
import { Component } from 'preact';
import { useCallback, useMemo, useRef, useState, useEffect, useLayoutEffect } from 'preact/hooks';
import { monthlyCost, pricePerSqm, type MonthlyCost } from '../lib/cost';
import { amount, date, kr, placeLine, sqm } from '../lib/format';
import { t, tn } from '../lib/i18n';
import { priceTrend } from '../lib/tracking';
import type { ListingKind, Settings, TrackedListing } from '../lib/types';
import * as act from '../ui/actions';
import { nextViewing } from '../ui/calendar';
import { Editable, NoteField, TagMarks, TagPicker, Toast, tagLabel, type ToastState } from '../ui/components';
import { addedMessage, CalendarAction } from '../ui/CalendarAction';
import { isInCalendar, viewingPlan, type PlanItem } from '../lib/viewings';
import { byDay, DayHead, noViewingLine, PlanEmpty, PlanExport, PlanNotes, TimeCell, useNow, ViewingWhen } from './ViewingPlan';
import { go } from './App';
import { hasCoord, lookup } from '../lib/travel';
import { minutesLabel, travelActive, useTravel } from '../ui/travel';
import { useOffers } from '../ui/state';
import { saveSettings } from '../lib/store';

type TravelCell = ReturnType<typeof lookup>;
import { MapView } from './MapView';
import { OfferNudge } from './OfferNudge';
import { PhotoButton } from './BookPhotos';

type Group = 'current' | 'struck' | 'gone';
type SortKey = 'added' | 'address' | 'price' | 'area' | 'ppsqm' | 'monthly' | 'viewing' | 'travel';

interface Row {
  l: TrackedListing;
  cost: MonthlyCost;
  price: number;
  ppsqm?: number;
  viewing?: string;
  group: Group;
}

export function groupOf(l: TrackedListing): Group {
  if (l.rejected) return 'struck';
  if (l.facts.status && l.facts.status !== 'active') return 'gone';
  return 'current';
}

export function buildRows(book: Map<string, TrackedListing>, kind: ListingKind, settings: Settings): Row[] {
  const rows: Row[] = [];
  for (const l of book.values()) {
    if (l.kind !== kind) continue;
    const cost = monthlyCost(kind, l.facts, l.overrides, settings);
    rows.push({
      l,
      cost,
      price: cost.kind === 'buy' ? cost.price : cost.rent,
      ppsqm: pricePerSqm(cost, l.facts),
      viewing: nextViewing(l.facts.viewings)?.start,
      group: groupOf(l),
    });
  }
  return rows;
}

// One collator for every comparison: localeCompare(…, 'nb') builds a new one per call.
const collator = new Intl.Collator('nb');

/** Rows rendered at first; more are added as the user scrolls near the end. */
const ROW_BATCH = 60;

/** The viewing view shows every viewing Finn lists, however far ahead. */
const PLAN_DAYS = 400;

const SORTERS: Record<SortKey, (a: Row, b: Row) => number> = {
  added: (a, b) => a.l.addedAt - b.l.addedAt,
  address: (a, b) => collator.compare(a.l.facts.address ?? a.l.facts.title ?? '', b.l.facts.address ?? b.l.facts.title ?? ''),
  price: (a, b) => a.price - b.price,
  area: (a, b) => (a.l.facts.area ?? 0) - (b.l.facts.area ?? 0),
  ppsqm: (a, b) => (a.ppsqm ?? Infinity) - (b.ppsqm ?? Infinity),
  // Homes without a price have no real monthly cost; keep them at the end.
  monthly: (a, b) => (a.cost.incomplete ? Infinity : a.cost.monthly) - (b.cost.incomplete ? Infinity : b.cost.monthly) || 0,
  // Sorted in Homes, where the travel times are known.
  travel: () => 0,
  viewing: (a, b) => ((a.viewing ?? '9999') < (b.viewing ?? '9999') ? -1 : (a.viewing ?? '9999') > (b.viewing ?? '9999') ? 1 : 0),
};

export function Homes(props: {
  book: Map<string, TrackedListing>;
  settings: Settings;
  kind: ListingKind;
  selected: string[];
  setSelected: (ids: string[]) => void;
  /** 'viewings' groups the homes you're considering by viewing day; 'map' puts them on a map. */
  mode?: 'list' | 'viewings' | 'map';
}) {
  const { settings, kind, selected, setSelected } = props;
  const [pickedGroup, setGroup] = useState<Group>('current');
  const [query, setQuery] = useState('');
  const [pickedTag, setTagFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'added', dir: -1 });
  const [toast, setToast] = useState<ToastState>();
  const [notice, setNotice] = useState('');

  const all = useMemo(() => buildRows(props.book, kind, settings), [props.book, kind, settings]);
  const counts = { current: 0, struck: 0, gone: 0 };
  for (const r of all) counts[r.group]++;
  // A tab that has emptied (the last struck home restored, or a switch from
  // buying to renting) falls back to the current homes instead of a blank table.
  const group: Group = counts[pickedGroup] === 0 ? 'current' : pickedGroup;
  const usedTags = useMemo(() => settings.tags.filter((tg) => all.some((r) => r.l.tags.includes(tg.id))), [settings.tags, all]);
  // Same for a tag filter whose tag is no longer on any home here.
  const tagFilter = pickedTag && !usedTags.some((tg) => tg.id === pickedTag) ? null : pickedTag;
  // The viewing view is for the homes you're considering; ruled-out and
  // sold homes always show as a list.
  const byViewing = props.mode === 'viewings' && group === 'current';
  const onMap = props.mode === 'map' && group === 'current';
  const now = useNow(byViewing);
  // Shown in every view, so the switch keeps its width and nothing beside it moves.
  const viewingCount = useMemo(() => viewingPlan(props.book.values(), Date.now(), PLAN_DAYS).reduce((n, d) => n + d.items.filter((it) => it.listing.kind === kind).length, 0), [props.book, kind]);

  const q = query.trim().toLowerCase();
  // Travel time (opt-in). Asked for the homes on screen; sorting uses what is known.
  const [travelHomes, setTravelHomes] = useState<TrackedListing['facts'][]>([]);
  const travel = useTravel(travelHomes);
  const tActive = travelActive(travel);
  const travelOf = (l: TrackedListing): TravelCell | undefined =>
    !tActive ? undefined : hasCoord(l.facts) ? lookup(l.facts, travel.state.places, travel.cache) : [];
  const firstMin = (l: TrackedListing) => {
    const m = travelOf(l)?.[0]?.min;
    return typeof m === 'number' ? m : Infinity;
  };
  const sortKey: SortKey = sort.key === 'travel' && !tActive ? 'added' : sort.key;
  const passes = (r: Row) => {
    if (tagFilter === null ? false : tagFilter === '' ? r.l.tags.length > 0 : !r.l.tags.includes(tagFilter)) return false;
    if (!q) return true;
    const f = r.l.facts;
    return [f.address, f.title, f.city, f.localArea, r.l.note, r.l.rejected?.reason, r.l.id].some((s) => s?.toLowerCase().includes(q));
  };
  const rows = useMemo(
    () =>
      all
        .filter((r) => r.group === group && passes(r))
        .sort((a, b) => (sortKey === 'travel' ? firstMin(a.l) - firstMin(b.l) || 0 : SORTERS[sortKey](a, b)) * sort.dir),
    [all, group, tagFilter, q, sort, sortKey, sortKey === 'travel' ? travel?.cache : null],
  );
  // Viewing view: one row per viewing (a home with two shows twice), for the
  // homes the tabs, tag filter and search let through, in time order.
  // Built from those homes only, so a clash or tight gap never names a home
  // that isn't on screen (a rental on the buying tab, a home the search hides).
  const rowById = useMemo(() => new Map(rows.map((r) => [r.l.id, r])), [rows]);
  const planItems = useMemo(() => (byViewing ? viewingPlan(rows.map((r) => r.l), now, PLAN_DAYS).flatMap((d) => d.items) : []), [byViewing, rows, now]);
  // The map shows the same homes; ruled-out ones it can add on request.
  const mapHomes = useMemo(() => (onMap ? rows.map((r) => r.l) : []), [onMap, rows]);
  const mapStruck = useMemo(() => (onMap ? all.filter((r) => r.group === 'struck' && passes(r)).map((r) => r.l) : []), [onMap, all, tagFilter, q]);
  const withoutViewing = useMemo(() => {
    if (!byViewing) return 0;
    const shown = new Set(planItems.map((it) => it.listing.id));
    return rows.filter((r) => !shown.has(r.l.id)).length;
  }, [byViewing, rows, planItems]);


  // A long book renders in batches: the first screenful at once, the rest as
  // the end of the table scrolls into view. Start over when the list changes.
  const [limit, setLimit] = useState(ROW_BATCH);
  useEffect(() => setLimit(ROW_BATCH), [kind, group, tagFilter, q, sort, byViewing, onMap]);
  const more = useRef<HTMLDivElement>(null);
  const hasMore = !onMap && (byViewing ? planItems.length : rows.length) > limit;
  const visible = rows.slice(0, limit);
  const visiblePlan = planItems.slice(0, limit);
  const visibleKey = (byViewing ? visiblePlan.map((it) => it.listing.id) : visible.map((r) => r.l.id)).join(',');
  // The map asks only for the home whose card is open, so nothing here.
  useEffect(() => setTravelHomes(onMap ? [] : (byViewing ? visiblePlan.map((it) => it.listing) : visible.map((r) => r.l)).map((l) => l.facts)), [visibleKey, onMap]);
  useEffect(() => {
    if (!hasMore || !more.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setLimit((n) => n + ROW_BATCH), { rootMargin: '1200px 0px' });
    io.observe(more.current);
    return () => io.disconnect();
  }, [hasMore, limit]);

  // Rows are memoised, so the callbacks they get must not change identity.
  const latest = useRef({ selected, setSelected });
  latest.current = { selected, setSelected };
  const toggleSel = useCallback((id: string) => {
    const { selected, setSelected } = latest.current;
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id));
    else setSelected([...selected, id]);
  }, []);

  // The header box covers the rows the filter shows, all of them, not just
  // the batch rendered so far.
  const rowIds = byViewing ? [...new Set(planItems.map((it) => it.listing.id))] : rows.map((r) => r.l.id);
  // Sets, since "select all" can put thousands of homes in both lists.
  const selSet = new Set(selected);
  const selHere = rowIds.filter((id) => selSet.has(id)).length;
  const allHere = rowIds.length > 0 && selHere === rowIds.length;
  // The selection only ever holds homes on screen: a new filter, search or
  // tab (or a home leaving the list) drops the rest, so the bar's actions
  // never reach homes the user can't see.
  const rowKey = rowIds.join(',');
  useEffect(() => {
    const here = new Set(rowIds);
    const keep = selected.filter((id) => here.has(id));
    if (keep.length !== selected.length) setSelected(keep);
  }, [rowKey, selected.length]);
  const selAll = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (selAll.current) selAll.current.indeterminate = selHere > 0 && !allHere;
  });
  const toggleAll = () => {
    if (allHere) {
      const here = new Set(rowIds);
      setSelected(selected.filter((id) => !here.has(id)));
    } else setSelected([...selected, ...rowIds.filter((id) => !selSet.has(id))]);
  };

  // What the selection bar can do to every picked home at once, with undo.
  const picked = selected.map((id) => props.book.get(id)).filter(Boolean) as TrackedListing[];
  const bulkStrike = async () => {
    const before = picked.filter((l) => !l.rejected);
    await act.strikeMany(before.map(act.ctxOf));
    setSelected([]);
    setToast({ message: tn('bulkStruckOne', 'bulkStruck', before.length), action: { label: t('undo'), run: () => act.putBackMany(before) } });
  };
  const bulkRestore = async () => {
    const before = picked.filter((l) => l.rejected);
    await act.restoreMany(before.map(act.ctxOf));
    setSelected([]);
    setToast({ message: tn('bulkRestoredOne', 'bulkRestored', before.length), action: { label: t('undo'), run: () => act.putBackMany(before) } });
  };
  const bulkRemove = async () => {
    const before = picked;
    await act.removeManyFromBook(before.map((l) => l.id));
    setSelected([]);
    setToast({ message: tn('bulkRemovedOne', 'bulkRemoved', before.length), action: { label: t('undo'), run: () => act.putBackMany(before) } });
  };
  const anyStruck = picked.some((l) => l.rejected);
  const anyLive = picked.some((l) => !l.rejected);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(id);
  }, [notice]);

  if (all.length === 0) return <Empty kind={kind} aim={settings.aim} />;

  // In the viewing view the order is the clock's, so headers are plain labels.
  const header = (key: SortKey, label: string, numeric = false) => byViewing ? (
    <th scope="col" class={`bb-col-${key}${numeric ? ' bb-num-col' : ''}`}>{label}</th>
  ) : (
    <th scope="col" class={`bb-col-${key}${numeric ? ' bb-num-col' : ''}`} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button
        type="button"
        class="bb-sort"
        onClick={() => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'added' ? -1 : 1 }))}
      >
        {label}
        {sort.key === key && (sort.dir === 1 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />)}
      </button>
    </th>
  );

  return (
    <section class="bb-homes">
      {kind === 'buy' && settings.aim !== 'ask' && !settings.loan && <OfferNudge />}
      <div class="bb-toolbar">
        <div class="bb-groups" role="tablist">
          {(['current', 'struck', 'gone'] as const).map((g) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={group === g}
              onClick={() => {
                setGroup(g);
                if (g !== 'current' && props.mode !== 'list') go('homes');
              }}
              disabled={g !== 'current' && counts[g] === 0}
            >
              {t(g === 'current' ? 'current' : g === 'struck' ? 'struckOut' : kind === 'rent' ? 'goneRent' : 'gone')}
              <span class="bb-num">{counts[g]}</span>
            </button>
          ))}
        </div>
        {group === 'current' && (
          <div class="bb-views" role="group" aria-label={t('viewSwitch')}>
            <button type="button" aria-pressed={!byViewing && !onMap} onClick={() => go('homes')} data-bb-view="list">
              <List aria-hidden="true" />
              {t('viewList')}
            </button>
            <button type="button" aria-pressed={byViewing} onClick={() => go('viewings')} data-bb-view="viewings">
              <CalendarDays aria-hidden="true" />
              {t('viewByViewing')}
              <span class="bb-num">{viewingCount > 0 ? viewingCount : ''}</span>
            </button>
            <button type="button" aria-pressed={onMap} onClick={() => go('map')} data-bb-view="map">
              <MapIcon aria-hidden="true" />
              {t('viewMap')}
            </button>
          </div>
        )}
        <label class="bb-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} placeholder={t('search')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        </label>
      </div>

      {usedTags.length > 0 && (
        <div class="bb-tagfilter" role="group" aria-label={t('tags')}>
          <button type="button" class="bb-tf" aria-pressed={tagFilter === null} onClick={() => setTagFilter(null)}>
            {t('filterAllTags')}
          </button>
          {usedTags.map((tg) => (
            <button key={tg.id} type="button" class="bb-tf bb-mark" data-color={tg.color} aria-pressed={tagFilter === tg.id} onClick={() => setTagFilter(tagFilter === tg.id ? null : tg.id)}>
              {tagLabel(tg)}
            </button>
          ))}
          <button type="button" class="bb-tf" aria-pressed={tagFilter === ''} onClick={() => setTagFilter(tagFilter === '' ? null : '')}>
            {t(group === 'current' ? 'untagged' : 'untaggedPlain')}
          </button>
        </div>
      )}

      {byViewing && <PlanExport items={planItems} book={props.book} onToast={setToast} />}

      {onMap ? (
        <MapView
          book={props.book}
          settings={settings}
          homes={mapHomes}
          struck={mapStruck}
          fitKey={`${kind}:${tagFilter}:${q}`}
          selected={selSet}
          onSelect={toggleSel}
        />
      ) : rows.length === 0 ? (
        <p class="bb-none">{t('noMatches')}</p>
      ) : byViewing && planItems.length === 0 ? (
        <PlanEmpty filtered={!!q || tagFilter !== null} />
      ) : (
        <div class="bb-table-wrap">
          <table class={`bb-table bb-homes-table${tActive ? ' bb-homes-table--travel' : ''}`}>
            <thead>
              <tr>
                <th scope="col" class="bb-sel-col">
                  <input ref={selAll} type="checkbox" checked={allHere} onChange={toggleAll} aria-label={allHere ? t('selectNone') : t('selectAll')} />
                </th>
                {byViewing && <th scope="col" class="bb-time-col">{t('colTime')}</th>}
                {header('address', t('colHome'))}
                {header('price', t(kind === 'rent' ? 'colRent' : 'colPrice'), true)}
                {header('area', t('colArea'), true)}
                {header('ppsqm', t('colPerSqm'), true)}
                {header('monthly', t('colMonthly'), true)}
                {tActive && header('travel', t('travelCol'), true)}
                <th scope="col" class="bb-col-tags">{t('colTags')}</th>
                <th scope="col" class="bb-note-col">{t('colNote')}</th>
                {!byViewing && header('viewing', t('colViewing'))}
                <th scope="col" class="bb-act-col">
                  <span class="bb-sr">{t('actions')}</span>
                </th>
              </tr>
            </thead>
            {byViewing ? (
              byDay(visiblePlan).map(([day, items]) => (
                <tbody key={day} class="bb-day">
                  <DayHead day={day} items={items} now={now} cols={tActive ? 11 : 10} />
                  {items.map((it) => (
                    <HomeRow
                      key={`${it.listing.id}-${it.startMs}`}
                      row={rowById.get(it.listing.id)!}
                      plan={it}
                      now={now}
                      travel={travelOf(it.listing)}
                      settings={settings}
                      selected={selSet.has(it.listing.id)}
                      onSelect={toggleSel}
                      onToast={setToast}
                    />
                  ))}
                </tbody>
              ))
            ) : (
              <tbody>
                {visible.map((r) => (
                  <HomeRow key={r.l.id} row={r} travel={travelOf(r.l)} settings={settings} selected={selSet.has(r.l.id)} onSelect={toggleSel} onToast={setToast} />
                ))}
              </tbody>
            )}
          </table>
          {hasMore && <div ref={more} class="bb-more" aria-hidden="true" />}
        </div>
      )}

      {(selected.length > 0 || notice) && (
        <div class="bb-selbar" role="region" aria-live="polite">
          {notice ? (
            <span>{notice}</span>
          ) : (
            <>
              <span>{selected.length === 1 ? t('pickOneMore') : selected.length > 5 ? t('selectedNMax', { n: selected.length }) : t('selectedN', { n: selected.length })}</span>
              {selected.length <= 5 && (
                <button type="button" class="bb-btn bb-btn--primary" disabled={selected.length < 2} onClick={() => go('compare', selected)}>
                  {selected.length < 2 ? t('compareBtn') : selected.length === 2 ? t('compareBoth') : t('compareN', { n: selected.length })}
                </button>
              )}
              {anyLive && (
                <button type="button" class="bb-btn bb-btn--quiet bb-on-ink" data-bb-bulk="strike" data-bb-tip={t('tipRuleOutSelected')} onClick={bulkStrike}>
                  <X aria-hidden="true" />
                  {t('notInterested')}
                </button>
              )}
              {anyStruck && (
                <button type="button" class="bb-btn bb-btn--quiet bb-on-ink" data-bb-bulk="restore" data-bb-tip={t('tipRestoreSelected')} onClick={bulkRestore}>
                  <Undo2 aria-hidden="true" />
                  {t('restore')}
                </button>
              )}
              <button type="button" class="bb-btn bb-btn--quiet bb-on-ink" data-bb-bulk="remove" onClick={bulkRemove} data-bb-tip-title={t('removeFromBook')} data-bb-tip={t('tipRemoveSelected')} aria-label={t('removeFromBook')}>
                <Trash2 aria-hidden="true" />
              </button>
              <button type="button" class="bb-btn bb-btn--quiet bb-on-ink" onClick={() => setSelected([])}>
                {t('clearSelection')}
              </button>
            </>
          )}
        </div>
      )}
      {byViewing && planItems.length > 0 && withoutViewing > 0 && <p class="bb-small bb-muted bb-plan-foot">{noViewingLine(withoutViewing)}</p>}
      {!onMap && <p class="bb-count bb-muted bb-small">
        {byViewing && planItems.length > 0 ? tn('countViewingsOne', 'countViewings', planItems.length) : tn('countHomesOne', 'countHomes', rows.length)}
      </p>}
      <Toast toast={toast} onDone={() => setToast(undefined)} />
    </section>
  );
}

interface RowProps {
  row: Row;
  /** Travel time per saved place; undefined when travel time is off. */
  travel?: TravelCell;
  settings: Settings;
  selected: boolean;
  onSelect: (id: string) => void;
  onToast: (t: ToastState) => void;
  /** In the viewing view: the viewing this row stands for. */
  plan?: PlanItem;
  now?: number;
}

/**
 * Re-renders only when its own listing, the settings or its selection
 * change, so an edit to one home doesn't redraw the whole book.
 */
class HomeRow extends Component<RowProps> {
  override shouldComponentUpdate(b: RowProps) {
    const a = this.props;
    return !(travelSig(a.travel) === travelSig(b.travel) && a.row.l === b.row.l && a.row.group === b.row.group && a.settings === b.settings && a.selected === b.selected && a.onSelect === b.onSelect && a.onToast === b.onToast && a.plan === b.plan && a.now === b.now);
  }
  override render() {
    return <HomeRowImpl {...this.props} />;
  }
}

function HomeRowImpl(props: RowProps) {
  const { row, settings } = props;
  const { l, cost } = row;
  const ctx = act.ctxOf(l);
  const f = l.facts;
  const [editing, setEditing] = useState<'note' | 'tags' | null>(null);
  const trend = priceTrend(l);
  const place = placeLine(f.localArea, f.city);
  const viewing = nextViewing(f.viewings);
  const plan = props.plan;
  const tagCell = useRef<HTMLTableCellElement>(null);
  const tagPop = useRef<HTMLDivElement>(null);
  const [popPos, setPopPos] = useState<{ top: number; left: number }>();

  // The picker floats over the page (fixed), so the table's own scroll box
  // can't cut it off, and opens upwards when there's no room below.
  useLayoutEffect(() => {
    if (editing !== 'tags') return setPopPos(undefined);
    const place = () => {
      const btn = tagCell.current?.querySelector('.bb-cell-btn')?.getBoundingClientRect();
      const pop = tagPop.current;
      if (!btn || !pop) return;
      const h = pop.offsetHeight;
      const w = pop.offsetWidth;
      const below = btn.bottom + 4;
      const fitsBelow = below + h <= window.innerHeight - 8;
      const top = fitsBelow ? below : btn.top - h - 4 > 8 ? btn.top - h - 4 : Math.max(8, window.innerHeight - h - 8);
      setPopPos({ top, left: Math.max(8, Math.min(btn.left, window.innerWidth - w - 8)) });
    };
    place();
    // The picker grows when "Ny merkelapp" opens its field: place it again.
    const ro = new ResizeObserver(place);
    if (tagPop.current) ro.observe(tagPop.current);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [editing, l.tags.length, settings.tags.length]);

  useEffect(() => {
    if (editing !== 'tags') return;
    const close = (e: MouseEvent) => !tagCell.current?.contains(e.target as Node) && setEditing(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setEditing(null);
      tagCell.current?.querySelector<HTMLElement>('.bb-cell-btn')?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [editing]);

  return (
    <tr
      class={[props.selected && 'is-selected', plan?.clashes.length && 'is-clash'].filter(Boolean).join(' ') || undefined}
      data-group={row.group}
      data-bb-plan-item={plan ? l.id : undefined}
    >
      <td class="bb-sel-col">
        <input
          type="checkbox"
          checked={props.selected}
          onChange={(e) => {
            // The box follows the selection, not the click: a sixth pick is
            // refused, and this row won't re-render to undo the tick itself.
            (e.currentTarget as HTMLInputElement).checked = props.selected;
            props.onSelect(l.id);
          }}
          aria-label={`${t('compare')}: ${f.address ?? l.id}`} />
      </td>
      {plan && <TimeCell it={plan} now={props.now ?? Date.now()} settings={settings} onToast={props.onToast} />}
      <td class="bb-home-cell">
        <div class="bb-home">
          {finnImage(act.coverImage(l), 240) ? (
            <PhotoButton listing={l}>
              <img class="bb-thumb" src={finnImage(act.coverImage(l), 240)} alt="" width={72} height={52} loading="lazy" decoding="async" />
            </PhotoButton>
          ) : <span class="bb-thumb bb-thumb--none">{l.kind === 'rent' ? <KeyRound /> : <House />}</span>}
          <div class="bb-home-text">
            <a class={`bb-home-addr${l.rejected ? ' bb-struck' : ''}`} href={listingUrl(l.id, l.url)} target="_blank" rel="noopener">
              {f.address || f.title || l.id}
            </a>
            <span class="bb-home-place">
              {[place, f.propertyType, f.bedrooms ? `${f.bedrooms}\u00a0${t('bedroomsShort')}` : null].filter(Boolean).join('\u00a0· ')}
            </span>
            {row.group === 'gone' && <span class="bb-gone-stamp">{t(f.status === 'rented' ? 'statusRented' : f.status === 'sold' ? 'statusSold' : 'statusInactive')}</span>}
            {l.rejected && (
              <span class="bb-pen-reason bb-small">
                {t('struckOn', { date: date(l.rejected.at) })}
                {l.rejected.reason ? ` · ${l.rejected.reason}` : ''}
              </span>
            )}
            {plan && <PlanNotes it={plan} />}
          </div>
        </div>
      </td>
      <td class="bb-num-col">
        <Editable
          label={t(l.kind === 'rent' ? 'colRent' : 'expectedPrice')}
          value={row.price}
          source={cost.kind === 'buy' ? cost.priceSource : cost.rentSource}
          onSave={(n) => act.setOverrides(ctx, l.kind === 'rent' ? { rentMonthly: n } : { price: n })}
        />
        {trend && (
          <span class={`bb-trend bb-trend--${trend.to < trend.from ? 'down' : 'up'}`} data-bb-tip={t(trend.to < trend.from ? 'priceDown' : 'priceUp', { field: t(trend.field === 'rentMonthly' ? 'rentLine' : 'askingPrice'), amount: kr(Math.abs(trend.to - trend.from)), date: date(trend.since) })}>
            {trend.to < trend.from ? '−' : '+'}
            {amount(Math.abs(trend.to - trend.from))}
          </span>
        )}
      </td>
      <td class="bb-num-col">{f.area != null ? sqm(f.area) : null}</td>
      <td class="bb-num-col">{row.ppsqm != null ? amount(row.ppsqm, 0) : null}</td>
      <td class="bb-num-col bb-monthly">{cost.incomplete ? null : amount(Math.round(cost.monthly / 10) * 10)}</td>
      {props.travel && (
        <td class="bb-num-col bb-travel-col">
          {props.travel.map(({ place, min }) => {
            const name = place.label || place.address;
            return (
              <span key={place.id} class="bb-travel-cell" data-bb-tip={min === null ? t('travelNoRoute', { place: name }) : min === undefined ? t('travelWorking') : t('travelTo', { min: minutesLabel(min), place: name })}>
                <span class={min == null ? 'bb-muted' : undefined}>{typeof min === 'number' ? minutesLabel(min) : min === null ? '' : '…'}</span>
                {props.travel!.length > 1 && <small>{name}</small>}
              </span>
            );
          })}
        </td>
      )}
      <td ref={tagCell} class="bb-tags-col">
        <button
          type="button"
          class="bb-cell-btn bb-tags-btn"
          onClick={() => setEditing(editing === 'tags' ? null : 'tags')}
          aria-expanded={editing === 'tags'}
        >
          {l.tags.length ? (
            <>
              <TagMarks ids={l.tags} tags={settings.tags} />
              <span class="bb-tag-more">
                <Plus aria-hidden="true" />
                <span class="bb-sr">{t('moreTags')}</span>
              </span>
            </>
          ) : (
            <span class="bb-placeholder">{t('addTag')}</span>
          )}
        </button>
        {editing === 'tags' && (
          <div ref={tagPop} class="bb-cell-pop" style={popPos ? { top: `${popPos.top}px`, left: `${popPos.left}px` } : { visibility: 'hidden' }}>
            <TagPicker
              tags={settings.tags}
              selected={l.tags}
              onToggle={(id) => act.toggleTag(ctx, id)}
              onCreate={async (tag) => {
                await act.createTag(tag);
                await act.toggleTag(ctx, tag.id);
              }}
            />
          </div>
        )}
      </td>
      <td class="bb-note-col">
        {editing === 'note' ? (
          <div class="bb-note-edit" onFocusOut={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && setEditing(null)}>
            <NoteField autoFocus kind={l.kind} value={l.note} rows={3} onSave={(note) => act.setNote(ctx, note)} onDone={() => setEditing(null)} />
          </div>
        ) : (
          <button type="button" class="bb-cell-btn bb-note-cell" onClick={() => setEditing('note')}>
            {l.note ? l.note : <span class="bb-placeholder">{t('noteShort')}</span>}
          </button>
        )}
      </td>
      {!plan && <td class="bb-viewing-col">
        {viewing ? (
          <span class="bb-viewing-cell">
            <ViewingWhen start={viewing.start} />
            {row.group === 'current' && (
              <CalendarAction
                icon
                ctx={ctx}
                viewing={viewing}
                link={settings.calendarLink}
                asked={settings.calendarAsked}
                note={l.note}
                inCalendar={isInCalendar(l, viewing)}
                onAdded={(how) => props.onToast({ message: addedMessage(how) })}
              />
            )}
          </span>
        ) : null}
      </td>}
      <td class="bb-act-col">
        <div class="bb-row-acts">
          <a class="bb-icon-btn" href={listingUrl(l.id, l.url)} target="_blank" rel="noopener" data-bb-tip={t('openOnFinn')} aria-label={t('openOnFinn')}>
            <ExternalLink />
          </a>
          {safeLinkUrl(f.prospectusUrl) && (
            <a
              class="bb-icon-btn"
              href={safeLinkUrl(f.prospectusUrl)}
              target="_blank"
              rel="noopener noreferrer"
              data-bb-tip={t('prospectusLink')}
              aria-label={t('prospectusLink')}
            >
              <FileText />
            </a>
          )}
          {l.rejected ? (
            <button type="button" class="bb-icon-btn" data-bb-tip-title={t('restore')} data-bb-tip={t('tipRestore')} aria-label={t('restore')} onClick={() => act.restore(ctx)}>
              <Undo2 />
            </button>
          ) : (
            <button
              type="button"
              class="bb-icon-btn bb-icon-btn--pen"
              data-bb-tip-title={t('notInterested')}
              data-bb-tip={t('strikeHint')}
              aria-label={t('notInterested')}
              onClick={async () => {
                await act.strike(ctx);
                props.onToast({ message: t('struckToast'), action: { label: t('undo'), run: () => act.restore(ctx) } });
              }}
            >
              <X />
            </button>
          )}
          <button
            type="button"
            class="bb-icon-btn"
            data-bb-tip-title={t('removeFromBook')}
            data-bb-tip={t('tipRemoveFromBook')}
            aria-label={t('removeFromBook')}
            onClick={async () => {
              await act.removeFromBook(l.id);
              props.onToast({ message: t('removedFromBook'), action: { label: t('undo'), run: () => act.putBack(l) } });
            }}
          >
            <Trash2 />
          </button>
        </div>
      </td>
    </tr>
  );
}

/** Opened right after install (the background opens `#welcome`). */
const firstRun = location.hash === '#welcome';

function Empty({ kind, aim }: { kind: ListingKind; aim: Settings['aim'] }) {
  const offers = useOffers();
  // Until buying or renting is known, both doors are open, and the one
  // taken answers it.
  const both = aim === 'ask';
  return (
    <section class="bb-empty">
      <h2 class="bb-serif">{t(firstRun ? 'welcomeTitle' : 'emptyTitle')}</h2>
      <p>{t('emptyBody')}</p>
      <ol class="bb-steps">
        <li>{t('emptyStep1')}</li>
        <li>{t('emptyStep2')}</li>
        <li>{t('emptyStep3')}</li>
      </ol>
      <p class="bb-row">
        {(both || kind === 'buy') && (
          <a class={`bb-btn ${both ? 'bb-btn--quiet bb-btn--outline' : 'bb-btn--primary'}`} href="https://www.finn.no/realestate/homes/search.html" target="_blank" rel="noopener" onClick={() => both && saveSettings({ aim: 'buy' })}>
            <House aria-hidden="true" />
            {t('goToFinnBuy')}
          </a>
        )}
        {(both || kind === 'rent') && (
          <a class={`bb-btn ${both ? 'bb-btn--quiet bb-btn--outline' : 'bb-btn--primary'}`} href="https://www.finn.no/realestate/lettings/search.html" target="_blank" rel="noopener" onClick={() => both && saveSettings({ aim: 'rent' })}>
            <KeyRound aria-hidden="true" />
            {t('goToFinnRent')}
          </a>
        )}
      </p>
      {offers && offers.offers.length === 0 && aim !== 'rent' && (
        <p class="bb-small bb-muted">
          {t(both ? 'setUpFinancingLeadAsk' : 'setUpFinancingLead')}{' '}
          <button type="button" class="bb-link" onClick={() => go('money')}>
            {t('setUpFinancing')}
          </button>
        </p>
      )}
      {firstRun && <p class="bb-small bb-muted bb-pin-tip">{t('pinTip')}</p>}
    </section>
  );
}

function travelSig(t: TravelCell | undefined): string {
  // Travel off and "no position, so no route" must differ, or a row that
  // first rendered without the column never gets its cell.
  return t ? `on|${t.map((x) => `${x.place.id}:${x.place.label}:${x.min}`).join('|')}` : 'off';
}
