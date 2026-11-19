/**
 * Finn's real estate pages are React Router apps. The data a page was
 * rendered from is embedded as a "turbo-stream" payload:
 *
 *   window.__reactRouterContext.streamController.enqueue("[{\"_1\":2,...}]\n");
 *
 * The payload is a flat JSON array where objects and arrays refer to other
 * entries by index, and object keys are written as "_<index of key string>".
 * Decoding it gives the same `loaderData` the page itself uses, which is far
 * more reliable than reading visible text.
 *
 * Works on plain HTML strings, so the same code serves the content script and
 * a background checker that fetches listing pages.
 */

type Json = Record<string, unknown>;

// turbo-stream's reserved negative indices.
const UNDEFINED = -1;
const HOLE = -2;
const NAN = -3;
const POS_INF = -4;
const NEG_INF = -5;
const NEG_ZERO = -6;
const NULL = -7;

/** Reads the JSON string literal starting at `start` (which must be a quote). */
function readStringLiteral(src: string, start: number): string | undefined {
  if (src[start] !== '"') return undefined;
  let i = start + 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') i += 2;
    else if (c === '"') break;
    else i++;
  }
  if (i >= src.length) return undefined;
  try {
    return JSON.parse(src.slice(start, i + 1)) as string;
  } catch {
    return undefined;
  }
}

/** All payload chunks the page enqueued, in order. */
export function extractStreamChunks(html: string): string[] {
  const marker = 'streamController.enqueue(';
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = html.indexOf(marker, from);
    if (at < 0) break;
    const s = readStringLiteral(html, at + marker.length);
    if (s != null) out.push(s);
    from = at + marker.length;
  }
  return out;
}

/** Decodes the first (synchronous) turbo-stream line. Promises are left as undefined. */
export function decodeTurboStream(line: string): unknown {
  let data: unknown[];
  try {
    data = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!Array.isArray(data)) return undefined;
  try {
    return decodeData(data);
  } catch {
    // A pathological payload (say, nesting deep enough to overflow the stack).
    return undefined;
  }
}

function decodeData(data: unknown[]): unknown {
  const memo = new Map<number, unknown>();

  const decode = (index: number): unknown => {
    switch (index) {
      case UNDEFINED:
      case HOLE:
        return undefined;
      case NULL:
        return null;
      case NAN:
        return Number.NaN;
      case POS_INF:
        return Number.POSITIVE_INFINITY;
      case NEG_INF:
        return Number.NEGATIVE_INFINITY;
      case NEG_ZERO:
        return -0;
    }
    if (typeof index !== 'number' || index < 0 || index >= data.length) return undefined;
    if (memo.has(index)) return memo.get(index);
    const v = data[index];
    if (Array.isArray(v)) {
      // Typed values: ["D", ms] date, ["P", id] promise, ["S", ...] set, etc.
      if (typeof v[0] === 'string' && v[0].length === 1) {
        const out = v[0] === 'D' && typeof v[1] === 'number' ? new Date(v[1]).toISOString() : undefined;
        memo.set(index, out);
        return out;
      }
      const arr: unknown[] = [];
      memo.set(index, arr);
      for (const x of v) arr.push(decode(x as number));
      return arr;
    }
    if (v && typeof v === 'object') {
      const obj: Json = {};
      memo.set(index, obj);
      for (const [k, x] of Object.entries(v as Record<string, number>)) {
        const key = k.startsWith('_') ? data[Number(k.slice(1))] : k;
        if (typeof key === 'string' && key !== '__proto__') obj[key] = decode(x);
      }
      return obj;
    }
    memo.set(index, v);
    return v;
  };

  return decode(0);
}

/** The page's `loaderData`, keyed by route id. */
export function extractLoaderData(html: string): Record<string, Json> | undefined {
  const [first] = extractStreamChunks(html);
  if (!first) return undefined;
  const line = first.split('\n')[0];
  const root = decodeTurboStream(line) as Json | undefined;
  const ld = root?.loaderData;
  return ld && typeof ld === 'object' ? (ld as Record<string, Json>) : undefined;
}

/** Depth-first search for the first object having `key`. */
export function findKey(root: unknown, key: string, depth = 0): any {
  if (!root || typeof root !== 'object' || depth > 14) return undefined;
  if (!Array.isArray(root) && key in (root as Json)) return (root as Json)[key];
  for (const v of Object.values(root as Json)) {
    const hit = findKey(v, key, depth + 1);
    if (hit !== undefined) return hit;
  }
  return undefined;
}
