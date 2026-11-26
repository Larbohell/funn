// Store screenshots: the KI mark ("KI-GENERERT BILDE / AI-GENERATED PICTURE")
// on every AI-generated photo a screenshot shows.
//
// findPhotos() asks the page where each of our photos sits on screen (also
// inside our closed shadow roots, through the DevTools protocol), clipped by
// whatever hides part of it (a carousel, a scrolled panel). composeStore()
// then crops and scales a screenshot to the store's 1280x800 and stamps the
// mark into the bottom-right corner of every photo, white on dark corners,
// black on light ones, the black disc on busy mid-tones.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { photoKey } from './fake-homes.mjs';

const MARKS = Object.fromEntries(['white', 'black', 'disc'].map((n) => [n, readFileSync(resolve(`store/ai-mark/${n}.png`)).toString('base64')]));

/** Visible boxes (CSS px, page coordinates when `fullPage`) of the photos whose key is in `aiKeys`. */
export async function findPhotos(page, aiKeys, { fullPage = false } = {}) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const imgs = [];
    const walk = (n) => {
      if (n.nodeName === 'IMG') imgs.push(n.backendNodeId);
      for (const c of n.children ?? []) walk(c);
      for (const s of n.shadowRoots ?? []) walk(s);
      if (n.contentDocument) walk(n.contentDocument);
    };
    walk(root);
    const out = [];
    for (const backendNodeId of imgs) {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId }).catch(() => ({}));
      if (!object) continue;
      const res = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        returnByValue: true,
        arguments: [{ value: fullPage }],
        functionDeclaration: `function (fullPage) {
          const el = this;
          const src = el.currentSrc || el.src;
          if (!src || !el.complete || !el.naturalWidth) return { why: 'not loaded', src };
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) return { why: 'invisible', src };
          let r = el.getBoundingClientRect();
          let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
          // Clip by every ancestor that hides overflow, across shadow roots.
          let n = el;
          for (;;) {
            n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
            // The body's overflow belongs to the viewport (CSS propagates it there).
            if (!n || n === document.documentElement || n === document.body) break;
            const s = getComputedStyle(n);
            if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return { why: 'hidden by ' + n.tagName + '.' + n.className, src };
            const cx = s.overflowX !== 'visible', cy = s.overflowY !== 'visible';
            if (cx || cy) {
              const b = n.getBoundingClientRect();
              if (cx) { x0 = Math.max(x0, b.left); x1 = Math.min(x1, b.right); }
              if (cy) { y0 = Math.max(y0, b.top); y1 = Math.min(y1, b.bottom); }
            }
          }
          if (!fullPage) { x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, innerWidth); y1 = Math.min(y1, innerHeight); }
          if (x1 - x0 < 16 || y1 - y0 < 16) return { why: 'clipped ' + [x0, y0, x1, y1].map(Math.round), src };
          // Pick the first corner where nothing sits on top of the photo:
          // our toasts, Finn's buttons and icons. Same size rule as markPlace().
          const w = x1 - x0, h = y1 - y0, short = Math.min(w, h);
          const size = Math.round(Math.min(120, Math.max(50, short * 0.28), short * 0.42));
          const inset = Math.round(Math.max(4, size * 0.14));
          const root = el.getRootNode();
          const er = el.getBoundingClientRect();
          const clear = (hit) => !hit || hit === el || hit.contains(el)
            // Finn's cards lay one link over the whole card.
            || (hit.tagName === 'A' && (() => { const r = hit.getBoundingClientRect(); return r.left <= er.left + 1 && r.top <= er.top + 1 && r.right >= er.right - 1 && r.bottom >= er.bottom - 1; })());
          const free = (mx, my) => {
            for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.02, 0.5, 0.98]) {
              const px = mx + size * fx, py = my + size * fy;
              if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) continue;
              if (!clear(root.elementFromPoint(px, py))) return false;
            }
            return true;
          };
          const corners = [[x1 - size - inset, y1 - size - inset], [x0 + inset, y1 - size - inset], [x1 - size - inset, y0 + inset], [x0 + inset, y0 + inset]];
          const at = corners.find(([mx, my]) => free(mx, my));
          // A photo strip that only peeks out under something else (Finn's
          // sticky header over a card scrolled up) isn't seen: no mark.
          if (!at && !clear(root.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2))) return { why: 'covered', src };
          const dx = fullPage ? scrollX : 0, dy = fullPage ? scrollY : 0;
          const [mx, my] = at ?? corners[0];
          return { src, x: x0 + dx, y: y0 + dy, w, h, mark: { x: mx + dx, y: my + dy, size }, covered: !at };
        }`,
      }).catch((e) => ({ result: { value: { why: String(e) } } }));
      if (res?.exceptionDetails && process.env.DEBUG_MARKS) console.log('  error', res.exceptionDetails.exception?.description?.slice(0, 200));
      let box = res?.result?.value;
      if (box?.why) { if (process.env.DEBUG_MARKS && /finncdn/.test(box.src ?? '')) console.log('  skip', box.why, (box.src ?? '').slice(0, 100)); box = null; }
      if (process.env.DEBUG_MARKS && box) console.log('  photo?', aiKeys.has(photoKey(box.src)), box.src.slice(0, 110), Math.round(box.w), Math.round(box.h));
      if (box && aiKeys.has(photoKey(box.src))) {
        if (box.covered) console.log('WARN: every corner of an AI photo is covered; mark goes bottom-right', box.src.slice(0, 100));
        out.push(box);
      }
    }
    return out;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

/** Mark size and place for a photo box, in CSS px. */
export function markPlace(b) {
  if (b.mark) return b.mark;
  const short = Math.min(b.w, b.h);
  // Big enough to read where the photo allows, never more than ~40% of it.
  const size = Math.round(Math.min(120, Math.max(50, short * 0.28), short * 0.42));
  const inset = Math.round(Math.max(4, size * 0.14));
  return { x: b.x + b.w - size - inset, y: b.y + b.h - size - inset, size };
}

let canvasPage;
/**
 * Writes `outPath`: the top `frame` (CSS px) of the screenshot at `pngPath`,
 * scaled to `out`, with the mark on each photo box (CSS px, `scale` device px
 * per CSS px in the screenshot).
 */
export async function composeStore(browserCtx, { pngPath, outPath, boxes, scale = 1, frame = { w: 1440, h: 900 }, out = { w: 1280, h: 800 }, crop = null }) {
  canvasPage ??= await browserCtx.newPage();
  const src = readFileSync(pngPath).toString('base64');
  const marks = boxes.map(markPlace);
  const data = await canvasPage.evaluate(async ({ src, marks, MARKS, scale, frame, out, crop }) => {
    const load = (b64) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/png;base64,' + b64; });
    const shot = await load(src);
    const m = Object.fromEntries(await Promise.all(Object.entries(MARKS).map(async ([k, v]) => [k, await load(v)])));
    const c = document.createElement('canvas');
    c.width = shot.width; c.height = shot.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(shot, 0, 0);
    for (const p of marks) {
      const [x, y, s] = [p.x * scale, p.y * scale, p.size * scale].map(Math.round);
      if (x < 0 || y < 0 || x + s > c.width || y + s > c.height) continue;
      // Light under the mark's ring decides its colour.
      const px = g.getImageData(x, y, s, s).data;
      let sum = 0, sq = 0, n = 0;
      for (let i = 0; i < px.length; i += 16) {
        const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
        sum += l; sq += l * l; n++;
      }
      const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
      const which = mean < 0.5 && sd < 0.2 ? 'white' : mean > 0.72 && sd < 0.16 ? 'black' : 'disc';
      // The PNGs carry a 60/472 transparent margin; draw the mark itself at size s.
      const pad = s * (60 / 352);
      g.drawImage(m[which], x - pad, y - pad, s + 2 * pad, s + 2 * pad);
    }
    const o = document.createElement('canvas');
    o.width = out.w; o.height = out.h;
    const og = o.getContext('2d');
    og.imageSmoothingQuality = 'high';
    const f = crop ?? { x: 0, y: 0, w: frame.w, h: frame.h };
    og.drawImage(c, f.x * scale, f.y * scale, f.w * scale, f.h * scale, 0, 0, out.w, out.h);
    return o.toDataURL('image/png').split(',')[1];
  }, { src, marks, MARKS, scale, frame, out, crop });
  writeFileSync(outPath, Buffer.from(data, 'base64'));
  // The stores want 24-bit PNG without alpha; a canvas always writes alpha.
  try {
    execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGB").save(sys.argv[1])', outPath]);
  } catch { console.log('NOTE: python3 with Pillow not found; the store shot keeps its alpha channel'); }
}
