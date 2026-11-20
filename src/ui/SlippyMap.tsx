/**
 * A small slippy map over Kartverket's open map tiles (grey topographic map,
 * web mercator). Written by hand instead of pulling in a map library: the
 * book needs pan, zoom and a few dozen markers, and every tile comes from one
 * host that the extension's CSP allows (cache.kartverket.no).
 *
 * Positions are kept in "world pixels" at the current zoom: at zoom z the
 * whole world is 256·2^z pixels wide.
 */
import { Maximize, Minus, Plus } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';

export const TILE_ORIGIN = 'https://cache.kartverket.no';
const TILE = 256;
const MIN_Z = 4;
const MAX_Z = 17;

export const tileUrl = (z: number, x: number, y: number) => `${TILE_ORIGIN}/v1/wmts/1.0.0/topograatone/default/webmercator/${z}/${y}/${x}.png`;

export function project(lat: number, lng: number, z: number): [number, number] {
  const w = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * w, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * w];
}

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
}

/** Zoom and centre that fit all points in a box of w×h with some margin. */
export function fitView(points: MapPoint[], w: number, h: number, pad = 56): { z: number; cx: number; cy: number } {
  if (!points.length) {
    const [cx, cy] = project(64.5, 13, 5); // Norway
    return { z: 5, cx, cy };
  }
  for (let z = 15; z >= MIN_Z; z--) {
    const xy = points.map((p) => project(p.lat, p.lng, z));
    const xs = xy.map((p) => p[0]);
    const ys = xy.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (x1 - x0 <= w - pad * 2 && y1 - y0 <= h - pad * 2) return { z: points.length === 1 ? Math.min(z, 14) : z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  const [cx, cy] = project(points[0].lat, points[0].lng, MIN_Z);
  return { z: MIN_Z, cx, cy };
}

interface View {
  z: number;
  cx: number;
  cy: number;
}

export function SlippyMap<P extends MapPoint>(props: {
  points: P[];
  /** Changes when the map should zoom to fit the points again. */
  fitKey: string;
  /** What "fit" fits; defaults to all points. */
  fitPoints?: MapPoint[];
  renderPoint: (p: P) => ComponentChildren;
  /** Rendered above the point with this id (a popup card). */
  overlay?: { id: string; node: ComponentChildren };
  onBackgroundClick?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>();
  const latest = useRef({ view, size });
  latest.current = { view, size };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit on first size and whenever the set of points changes meaningfully.
  useEffect(() => {
    if (size.w && size.h) setView(fitView(props.fitPoints ?? props.points, size.w, size.h));
  }, [props.fitKey, size.w > 0 && size.h > 0]);

  const zoomAt = (dz: number, sx?: number, sy?: number) =>
    setView((v) => {
      if (!v) return v;
      const z = Math.max(MIN_Z, Math.min(MAX_Z, v.z + dz));
      if (z === v.z) return v;
      const { w, h } = latest.current.size;
      const fx = sx ?? w / 2;
      const fy = sy ?? h / 2;
      const k = 2 ** (z - v.z);
      const wx = (v.cx - w / 2 + fx) * k;
      const wy = (v.cy - h / 2 + fy) * k;
      return { z, cx: wx - fx + w / 2, cy: wy - fy + h / 2 };
    });

  const panBy = (dx: number, dy: number) => setView((v) => (v ? { ...v, cx: v.cx + dx, cy: v.cy + dy } : v));

  // Wheel zoom needs a non-passive listener to keep the page from scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let acc = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      acc += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      const now = Date.now();
      if (Math.abs(acc) < 60 || now - last < 180) return;
      last = now;
      const r = el.getBoundingClientRect();
      zoomAt(acc < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
      acc = 0;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Drag to pan. A press that barely moves is a click, not a drag.
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number } | null>(null);
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a, input, .bb-map-card')) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) box.current?.setPointerCapture(e.pointerId);
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    panBy(-dx, -dy);
  };
  const onPointerUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    if (box.current?.hasPointerCapture(e.pointerId)) box.current.releasePointerCapture(e.pointerId);
    if (!d.moved && !(e.target as HTMLElement).closest('button, a, input, .bb-map-card')) props.onBackgroundClick?.();
  };
  const onDblClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input, .bb-map-card')) return;
    const r = box.current!.getBoundingClientRect();
    zoomAt(e.shiftKey ? -1 : 1, e.clientX - r.left, e.clientY - r.top);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== box.current) return;
    const step = 96;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => panBy(-step, 0),
      ArrowRight: () => panBy(step, 0),
      ArrowUp: () => panBy(0, -step),
      ArrowDown: () => panBy(0, step),
      '+': () => zoomAt(1),
      '=': () => zoomAt(1),
      '-': () => zoomAt(-1),
    };
    const fn = keys[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  const left = view ? view.cx - size.w / 2 : 0;
  const top = view ? view.cy - size.h / 2 : 0;
  if (view && size.w) {
    const n = 2 ** view.z;
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${view.z}/${tx}/${ty}`, src: tileUrl(view.z, wx, ty), x: Math.round(tx * TILE - left), y: Math.round(ty * TILE - top) });
      }
    }
  }

  const pos = (p: MapPoint) => {
    const [x, y] = project(p.lat, p.lng, view!.z);
    return { x: Math.round(x - left), y: Math.round(y - top) };
  };
  const onScreen = (q: { x: number; y: number }) => q.x > -40 && q.y > -40 && q.x < size.w + 40 && q.y < size.h + 40;
  const overlayPoint = props.overlay && view ? props.points.find((p) => p.id === props.overlay!.id) : undefined;

  return (
    <div class="bb-map-frame">
      <div
        ref={box}
        class="bb-map"
        tabIndex={0}
        role="application"
        aria-roledescription={t('map')}
        aria-label={`${t('mapLabel')}. ${t('mapHelp')}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onDblClick={onDblClick}
        onKeyDown={onKeyDown}
      >
        <div class="bb-map-tiles" aria-hidden="true">
          {tiles.map((tl) => (
            <img
              key={tl.key}
              src={tl.src}
              alt=""
              width={TILE}
              height={TILE}
              draggable={false}
              decoding="async"
              referrerPolicy="no-referrer"
              style={{ transform: `translate(${tl.x}px, ${tl.y}px)` }}
              onLoad={(e) => (e.currentTarget as HTMLImageElement).classList.add('is-loaded')}
            />
          ))}
        </div>
        {view &&
          props.points.map((p) => {
            const q = pos(p);
            if (!onScreen(q)) return null;
            return (
              <div key={p.id} class="bb-map-pt" style={{ transform: `translate(${q.x}px, ${q.y}px)` }}>
                {props.renderPoint(p)}
              </div>
            );
          })}
        {overlayPoint && (
          <div
            class="bb-map-pop"
            data-below={pos(overlayPoint).y < 210 ? '' : undefined}
            style={{
              transform: `translate(${pos(overlayPoint).x}px, ${pos(overlayPoint).y}px)`,
              // Keep the card inside the map near the left and right edges.
              '--shift': `${Math.round(Math.max(0, 150 - pos(overlayPoint).x) - Math.max(0, pos(overlayPoint).x - (size.w - 150)))}px`,
            }}
          >
            {props.overlay!.node}
          </div>
        )}
      </div>
      <div class="bb-map-zoom">
        <button type="button" class="bb-icon-btn" aria-label={t('mapZoomIn')} data-bb-tip={t('mapZoomIn')} onClick={() => zoomAt(1)} disabled={view?.z === MAX_Z}>
          <Plus />
        </button>
        <button type="button" class="bb-icon-btn" aria-label={t('mapZoomOut')} data-bb-tip={t('mapZoomOut')} onClick={() => zoomAt(-1)} disabled={view?.z === MIN_Z}>
          <Minus />
        </button>
        <button type="button" class="bb-icon-btn" aria-label={t('mapFit')} data-bb-tip={t('mapFit')} onClick={() => size.w && setView(fitView(props.fitPoints ?? props.points, size.w, size.h))}>
          <Maximize />
        </button>
      </div>
      <p class="bb-map-credit">
        <a href="https://www.kartverket.no/" target="_blank" rel="noopener noreferrer">
          © Kartverket
        </a>
      </p>
    </div>
  );
}
