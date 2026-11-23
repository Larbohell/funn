/**
 * A small PDF writer for the agreement, so the PDF is made right here in the
 * browser and names and numbers never leave the computer. It knows exactly
 * what the agreement needs: the PDF's built-in Times fonts (no font files),
 * wrapped paragraphs with bold words and lines to write on, numbered lists,
 * simple ruled tables, a signature block, page numbers and a place for
 * initials at the foot of every page.
 */
import { WIDTHS, WIN_ANSI_EXTRA } from './pdfFonts';
import type { AgreementDoc, Block, Run } from './text';

type FontKey = 'R' | 'B' | 'I';
const FONT_NAME: Record<FontKey, keyof typeof WIDTHS> = { R: 'Times-Roman', B: 'Times-Bold', I: 'Times-Italic' };

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const LEFT = 70;
const RIGHT = PAGE_W - 70;
const TOP = PAGE_H - 70;
const BOTTOM = 86;
const WIDTH = RIGHT - LEFT;

const SIZE = 10.5;
const LEAD = 15;
const BLANK_UNIT = 5.2;

/** One character to its WinAnsi byte; anything the built-in fonts can't draw becomes "?". */
function byte(ch: string): number {
  const cp = ch.codePointAt(0)!;
  if (cp === 0xa0) return 0x20;
  if (cp === 0x2212) return 0x96; // minus sign → en dash
  if (cp === 0x2010 || cp === 0x2011) return 0x2d;
  if (cp >= 0x20 && cp < 0x7f) return cp;
  if (cp >= 0xa1 && cp <= 0xff) return cp;
  return WIN_ANSI_EXTRA[cp] ?? 0x3f;
}

export function measure(text: string, font: FontKey, size: number): number {
  const w = WIDTHS[FONT_NAME[font]];
  let sum = 0;
  for (const ch of text) sum += w[byte(ch) - 32] ?? 500;
  return (sum * size) / 1000;
}

function pdfString(text: string): string {
  let out = '';
  for (const ch of text) {
    const b = byte(ch);
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += '\\' + String.fromCharCode(b);
    else out += String.fromCharCode(b);
  }
  return `(${out})`;
}

// ---------- layout ----------

/** A word (or a writing line) placed on a line. */
interface Piece {
  text?: string;
  blank?: number;
  font: FontKey;
  w: number;
  /** Space before it, in points (0 at line start). */
  space: number;
  /** Follows the previous piece without a space. */
  glue?: boolean;
}

interface Page {
  ops: string[];
}

class Writer {
  pages: Page[] = [];
  y = TOP;
  page!: Page;

  constructor() {
    this.newPage();
  }

  newPage() {
    this.page = { ops: [] };
    this.pages.push(this.page);
    this.y = TOP;
  }

  room(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }

  text(x: number, y: number, s: string, font: FontKey, size: number) {
    if (!s) return;
    this.page.ops.push(`BT /F${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(s)} Tj ET`);
  }

  rule(x1: number, y: number, x2: number, width = 0.5, grey = 0.55) {
    this.page.ops.push(`${grey} G ${width} w ${x1.toFixed(2)} ${y.toFixed(2)} m ${x2.toFixed(2)} ${y.toFixed(2)} l S 0 G`);
  }
}

/** "§ 3", "75 %" and "850 000 kr" never break across lines, on paper or on screen. */
export function keepTogether(text: string): string {
  return text.replace(/(§|NOK) (?=\d)/g, '$1\u00a0').replace(/(\d) (?=%|kr\b)/g, '$1\u00a0');
}

/** Splits runs into pieces and wraps them to lines of at most `width` points. */
function wrap(runs: Run[], width: number, size: number, base: FontKey = 'R'): Piece[][] {
  // Words, each remembering whether a space came before it: a bold name
  // followed by "s" or "." glues on without one.
  const words: { text?: string; blank?: number; font: FontKey; glue: boolean }[] = [];
  let spaced = true;
  for (const r of runs) {
    if (typeof r === 'object' && 'blank' in r) {
      words.push({ blank: r.blank, font: base, glue: !spaced });
      spaced = false;
      continue;
    }
    const s = typeof r === 'string' ? r : r.b;
    const font: FontKey = typeof r === 'string' ? base : 'B';
    for (const part of keepTogether(s).split(/( +)/)) {
      if (!part) continue;
      if (/^ +$/.test(part)) {
        spaced = true;
        continue;
      }
      words.push({ text: part, font, glue: !spaced });
      spaced = false;
    }
  }
  const lines: Piece[][] = [];
  let line: Piece[] = [];
  let x = 0;
  const spaceW = measure(' ', base, size);
  for (let i = 0; i < words.length; i++) {
    // A glued word moves to the next line together with the word it hangs on.
    const word = words[i];
    const w = word.blank != null ? word.blank * BLANK_UNIT : measure(word.text!, word.font, size);
    const space = line.length && !word.glue ? spaceW : 0;
    if (line.length && x + space + w > width) {
      const carried: Piece[] = [];
      if (word.glue)
        while (line.length > 1) {
          const prev = line.pop()!;
          carried.unshift(prev);
          if (!prev.glue) break;
        }
      lines.push(line);
      line = carried.map((p, j) => ({ ...p, space: j === 0 ? 0 : p.space }));
      x = line.reduce((sum, p) => sum + p.space + p.w, 0);
      line.push({ ...word, w, space: 0 });
      x += w;
      continue;
    }
    line.push({ ...word, w, space });
    x += space + w;
  }
  if (line.length) lines.push(line);
  return lines.filter((l) => l.length);
}

function drawLine(wr: Writer, pieces: Piece[], x0: number, y: number, size: number) {
  let x = x0;
  for (const p of pieces) {
    x += p.space;
    if (p.blank != null) wr.rule(x, y - 2, x + p.w, 0.6, 0.35);
    else wr.text(x, y, p.text!, p.font, size);
    x += p.w;
  }
}

function paragraph(wr: Writer, runs: Run[], opts: { x?: number; width?: number; size?: number; lead?: number; font?: FontKey; after?: number } = {}) {
  const x = opts.x ?? LEFT;
  const width = opts.width ?? WIDTH;
  const size = opts.size ?? SIZE;
  const lead = opts.lead ?? LEAD;
  const lines = wrap(runs, width, size, opts.font ?? 'R');
  lines.forEach((line, i) => {
    // Never leave a single line of a paragraph alone at the foot of a page.
    if (i === 0 && lines.length > 1) wr.room(lead * 2);
    else wr.room(lead);
    drawLine(wr, line, x, wr.y - size, size);
    wr.y -= lead;
  });
  wr.y -= opts.after ?? 7;
}

function tableHeight(b: Extract<Block, { t: 'table' }>, rowsOf: Piece[][][][]): number {
  let h = b.head.length ? 20 : 0;
  for (const cells of rowsOf) h += Math.max(1, ...cells.map((c) => c.length)) * 14 + 8;
  return h + (b.empty ?? 0) * 24;
}

function table(wr: Writer, b: Extract<Block, { t: 'table' }>) {
  const xs: number[] = [];
  let acc = LEFT;
  for (const f of b.widths) {
    xs.push(acc);
    acc += f * WIDTH;
  }
  const pad = 6;
  const colW = (i: number) => b.widths[i] * WIDTH - pad * 2;
  const rowsOf = b.rows.map((row) => row.map((cell, i) => wrap(cell, colW(i), SIZE)));
  // Small tables stay on one page; the appendix table may run on.
  const h = tableHeight(b, rowsOf);
  if (h < 300) wr.room(h);
  if (b.head.length) {
    wr.room(20);
    b.head.forEach((head, i) => {
      const right = b.align?.[i] === 'r';
      const tw = measure(head, 'I', 9.5);
      wr.text(right ? xs[i] + b.widths[i] * WIDTH - pad - tw : xs[i] + pad, wr.y - 11, head, 'I', 9.5);
    });
    wr.y -= 17;
    wr.rule(LEFT, wr.y, RIGHT, 0.7, 0.3);
  }
  rowsOf.forEach((cells) => {
    const lines = Math.max(1, ...cells.map((c) => c.length));
    const rh = lines * 14 + 8;
    wr.room(rh);
    cells.forEach((cellLines, i) => {
      const right = b.align?.[i] === 'r';
      cellLines.forEach((line, li) => {
        const lw = line.reduce((s, p) => s + p.space + p.w, 0);
        const x = right ? xs[i] + b.widths[i] * WIDTH - pad - lw : xs[i] + pad;
        drawLine(wr, line, x, wr.y - 14 - li * 14, SIZE);
      });
    });
    wr.y -= rh;
    wr.rule(LEFT, wr.y, RIGHT, 0.4, 0.7);
  });
  for (let i = 0; i < (b.empty ?? 0); i++) {
    if (wr.y - 24 < BOTTOM) {
      wr.newPage();
      wr.rule(LEFT, wr.y, RIGHT, 0.7, 0.3);
    }
    wr.y -= 24;
    wr.rule(LEFT, wr.y, RIGHT, 0.4, 0.6);
  }
  wr.y -= 12;
}

function signatures(wr: Writer, names: [string, string], doc: AgreementDoc) {
  const nb = doc.lang === 'nb';
  wr.room(150);
  wr.y -= 18;
  const half = (WIDTH - 36) / 2;
  wr.rule(LEFT, wr.y, LEFT + half, 0.6, 0.35);
  wr.text(LEFT, wr.y - 12, nb ? 'Sted og dato' : 'Place and date', 'I', 9.5);
  wr.y -= 64;
  names.forEach((name, i) => {
    const x = LEFT + i * (half + 36);
    wr.rule(x, wr.y, x + half, 0.6, 0.35);
    wr.text(x, wr.y - 13, name || (nb ? 'Navn' : 'Name'), 'R', SIZE);
    wr.text(x, wr.y - 26, nb ? 'Signatur' : 'Signature', 'I', 9.5);
  });
  wr.y -= 40;
}

function blocks(wr: Writer, list: Block[], doc: AgreementDoc) {
  list.forEach((b, i) => {
    switch (b.t) {
      case 'title':
        wr.room(70);
        wr.text(LEFT, wr.y - 22, b.text, 'B', 22);
        wr.y -= 32;
        if (b.sub) paragraph(wr, b.sub, { size: 12, lead: 16, font: 'I', after: 10 });
        wr.y -= 8;
        break;
      case 'h': {
        // A heading always has its first lines under it.
        const next = list[i + 1];
        wr.room(next && next.t === 'table' ? 90 : 60);
        wr.y -= 8;
        wr.text(LEFT, wr.y - 12, b.text.replace('  ', ' '), 'B', 12);
        wr.y -= 22;
        break;
      }
      case 'p':
        paragraph(wr, b.runs, b.quiet ? { font: 'I', size: 9.5, lead: 13.5 } : {});
        break;
      case 'list':
        b.items.forEach((item, n) => {
          const label = b.bullets ? '•' : `${n + 1}.`;
          const lines = wrap(item, WIDTH - 20, SIZE);
          lines.forEach((line, li) => {
            wr.room(LEAD);
            if (li === 0) wr.text(LEFT, wr.y - SIZE, label, 'R', SIZE);
            drawLine(wr, line, LEFT + 20, wr.y - SIZE, SIZE);
            wr.y -= LEAD;
          });
          wr.y -= 4;
        });
        wr.y -= 4;
        break;
      case 'table':
        table(wr, b);
        break;
      case 'sign':
        signatures(wr, b.names, doc);
        break;
    }
  });
}

/** The finished PDF file as bytes. */
export function agreementPdf(doc: AgreementDoc, opts: { guide?: boolean } = {}): Uint8Array {
  const guide = opts.guide ?? true;
  const g = new Writer();
  if (guide) blocks(g, doc.guide, doc);
  const a = new Writer();
  blocks(a, doc.body, doc);
  a.newPage();
  blocks(a, doc.appendix, doc);

  // Feet: the guide says it is not part of the agreement; every agreement
  // page has room for both initials and its page number.
  if (guide) for (const p of g.pages) footNote(p, doc.guideNote);
  const total = a.pages.length;
  a.pages.forEach((p, i) => foot(p, doc, i + 1, total));
  return assemble([...(guide ? g.pages : []), ...a.pages], doc.title);
}

function footNote(p: Page, note: string) {
  p.ops.push(`BT /FI 9 Tf ${LEFT} 52 Td ${pdfString(note)} Tj ET`);
}

function foot(p: Page, doc: AgreementDoc, n: number, of: number) {
  const label = doc.pageLabel(n, of);
  const lw = measure(label, 'R', 9);
  const iw = measure(doc.initials, 'I', 9);
  p.ops.push(`BT /FI 9 Tf ${LEFT} 52 Td ${pdfString(doc.initials)} Tj ET`);
  p.ops.push(`0.35 G 0.6 w ${(LEFT + iw + 8).toFixed(2)} 50 m ${(LEFT + iw + 58).toFixed(2)} 50 l S`);
  p.ops.push(`${(LEFT + iw + 70).toFixed(2)} 50 m ${(LEFT + iw + 120).toFixed(2)} 50 l S 0 G`);
  p.ops.push(`BT /FR 9 Tf ${(RIGHT - lw).toFixed(2)} 52 Td ${pdfString(label)} Tj ET`);
}

function assemble(pages: Page[], title: string): Uint8Array {
  const objs: string[] = [];
  const add = (body: string) => (objs.push(body), objs.length);
  const catalog = add('');
  const pagesObj = add('');
  const fonts = (['R', 'B', 'I'] as FontKey[]).map((k) => [k, add(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_NAME[k]} /Encoding /WinAnsiEncoding >>`)] as const);
  const fontRes = fonts.map(([k, n]) => `/F${k} ${n} 0 R`).join(' ');
  const kids: number[] = [];
  for (const p of pages) {
    const stream = p.ops.join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << ${fontRes} >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(title)} /Producer (Funn) >>`);

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

/** Saves the PDF on the computer, through a link to a blob in this page: nothing is uploaded. */
export function downloadPdf(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
