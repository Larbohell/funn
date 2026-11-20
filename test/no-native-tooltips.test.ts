import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Lars dislikes the browser's grey tooltip: our UI uses data-bb-tip (see
// src/ui/tips.ts). This catches a `title=` slipping back onto an HTML element
// in JSX. Component props named title (e.g. <GalleryDialog title=…>) are fine.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

/** The attribute text of every lowercase (DOM) JSX tag, braces respected. */
function domTags(src: string): { tag: string; attrs: string; line: number }[] {
  const out: { tag: string; attrs: string; line: number }[] = [];
  const re = /<([a-z][\w-]*)(?=[\s>/])/g;
  for (let m; (m = re.exec(src)); ) {
    let i = m.index + m[0].length;
    let depth = 0;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ tag: m[1], attrs: src.slice(m.index + m[0].length, i), line: src.slice(0, m.index).split('\n').length });
  }
  return out;
}

describe('no native title tooltips', () => {
  const root = join(__dirname, '..', 'src');
  it('no HTML element in our JSX has a title attribute', () => {
    const found: string[] = [];
    for (const f of files(root)) {
      for (const t of domTags(readFileSync(f, 'utf8'))) {
        // Strip nested expressions so a `title=` inside {…} (e.g. a prop of a child) doesn't count.
        let flat = '';
        let depth = 0;
        for (const c of t.attrs) {
          if (c === '{') depth++;
          if (depth === 0) flat += c;
          if (c === '}') depth--;
        }
        if (/(^|\s)title=/.test(flat)) found.push(`${f.slice(root.length + 1)}:${t.line} <${t.tag}>`);
      }
    }
    expect(found).toEqual([]);
  });
});
