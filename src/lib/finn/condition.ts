/**
 * Reads the condition report summary (tilstandsrapport) that estate agents
 * write into the listing text on Finn.
 *
 * Finn has no field for it: agents paste a summary into the description, in
 * their own wording. So this parser only accepts phrasings it can read with
 * confidence, and returns nothing otherwise. Showing no summary is fine;
 * showing a wrong one is not.
 *
 * What we accept, per grade (TG2, TG3):
 *  - a stated count: "TG3 Store avvik - 0 punkter", "(TG2, totalt 39 stk.)",
 *    "totalt (0) stk. TG3", "TG1, antall 83, andel 86%", a summary table row,
 *    or a plain "Ingen forhold har fått tildelt tilstandsgrad 3";
 *  - a stated share: "TG3: 5%";
 *  - a list under a heading for that grade ("Følgende bygningsdeler har fått
 *    TG3:", "På denne eiendommen har følgende fått tilstandsgrad 3:") whose
 *    items carry a clear marker ("- ", "Vurdering av avvik:", "Avvik:") and
 *    which ends at the next heading. Then we count the items.
 * Two readings that disagree cancel each other out.
 */

/**
 * Bumped whenever the parser changes what it would read from the same text.
 * Summaries stored by an older parser are ignored (see readCondition), so a
 * count we no longer stand behind doesn't linger in someone's book.
 * v2 (20 Nov 2026): repeated lists counted once, split parts not counted.
 */
import { LISTING_TEXT_WARNINGS } from '../flags';

export const CONDITION_VERSION = 6;

/** The stored summary, if the current parser wrote it. */
export function readCondition<T extends { v?: number; tg3?: number }>(
  c: T | undefined,
): T | undefined {
  if (!LISTING_TEXT_WARNINGS) return undefined;
  return c?.v === CONDITION_VERSION ? c : undefined;
}

export interface ConditionSummary {
  /** Parser version, see CONDITION_VERSION. */
  v?: number;
  /** Number of items graded TG3 (big or serious deviations). */
  tg3?: number;
  /** Number of items graded TG2 (deviations that may need work). */
  tg2?: number;
  /** Share of all inspected items, percent, when only shares are given. */
  tg3Pct?: number;
  tg2Pct?: number;
  /** The agent's own words for each TG3 item, quoted as written. */
  tg3Items?: string[];
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  shy: "",
};

/** Listing text is HTML; we only need its lines. No DOM needed (service worker). */
export function htmlToLines(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|tr|table|section)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code =
          e[1] === "x" || e[1] === "X"
            ? parseInt(e.slice(2), 16)
            : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : "";
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .split("\n")
    .map((l) => l.replace(/[\s\u00a0\u2000-\u200b\u202f]+/g, " ").trim())
    .filter(Boolean);
}

type Grade = 2 | 3;
const GRADES: Grade[] = [2, 3];
const tg = (n: number | string) => `tg ?-?${n}(?![\\d%])`;

const MAX_ITEMS = 60;
/** Longer TG3 lists are counted but not quoted (keep in step with sanitize.ts). */
export const MAX_QUOTED = 30;
const MAX_QUOTE = 280;

/** Counts stated outright on one line. */
function statedCounts(line: string, n: Grade): number[] {
  const l = line.toLowerCase();
  const T = tg(n);
  const out: number[] = [];
  const add = (re: RegExp) => {
    const m = l.match(re);
    if (m) out.push(Number(m[1]));
  };
  // "TG3 Store avvik - 0 punkter", "TG3 (Store eller alvorlige avvik) - 3 stykk"
  add(
    new RegExp(
      `^${T}\\b[^\\d]{0,70}?[-–:]\\s*(\\d{1,3})\\s*(?:stk\\b|stykk|punkt)`,
    ),
  );
  // "totalt (0) stk. TG3", "7 stk. TG2"
  add(new RegExp(`(?:\\(|\\b)(\\d{1,3})\\)?\\s*(?:stk\\.?|stykk)\\s*${T}\\b`));
  // "(TG2, totalt 39 stk.)"
  add(new RegExp(`${T}\\s*,\\s*totalt\\s*(\\d{1,3})\\b`));
  // "TG1, antall 83, andel 86%."
  add(new RegExp(`^${T}\\s*,\\s*antall\\s*(\\d{1,3})\\b`));
  // "antall TG3: 4"
  add(new RegExp(`antall\\s*${T}\\s*[:=]?\\s*(\\d{1,3})\\b`));
  // Table row: "TG 3   Store eller alvorlige avvik (strakstiltak)   4   5 %"
  add(
    new RegExp(
      `^${T}\\s+[^\\d]{3,}?\\s(\\d{1,3})\\s+\\d{1,3}(?:[.,]\\d+)?\\s?%$`,
    ),
  );
  // "Ingen forhold har fått tildelt tilstandsgrad 3." / "Boligen har fått følgende TG3: INGEN"
  if (
    new RegExp(
      `\\bingen (?:forhold|punkter|bygningsdeler|avvik)\\b[^.]{0,40}(?:tilstandsgrad ${n}\\b|${T})`,
    ).test(l)
  )
    out.push(0);
  if (new RegExp(`følgende ${T}\\s*:\\s*ingen\\b`).test(l)) out.push(0);
  return out;
}

/** "Alle punktene har fått TG1", "tilstandsgrad 1, TG1, på alle punkter". */
function allGradeOne(line: string): boolean {
  const l = line.toLowerCase();
  if (/tg ?-?[23]\b|tilstandsgrad [23]\b|tgiu|tg ?iu/.test(l)) return false;
  return (
    /\b(?:alle|samtlige) (?:punktene|punkter|bygningsdelene|bygningsdeler|forhold)\b[^.]{0,30}(?:tg ?1\b|tilstandsgrad 1\b)/.test(
      l,
    ) ||
    /(?:tg ?1\b|tilstandsgrad 1\b)[^.]{0,20}\bpå alle (?:punkt|bygningsdel)/.test(
      l,
    )
  );
}

/** "TG3: 5%" */
function statedShare(line: string, n: Grade): number | undefined {
  const m = line
    .toLowerCase()
    .match(new RegExp(`^${tg(n)}\\s*[:=]?\\s*(\\d{1,3}(?:[.,]\\d+)?)\\s?%$`));
  if (!m) return undefined;
  const v = Number(m[1].replace(",", "."));
  return v >= 0 && v <= 100 ? v : undefined;
}

/** Which grade a heading line introduces, or 'other' for TG0/TG1/TGIU headings. */
function headingGrade(line: string): Grade | "other" | undefined {
  if (line.length > 170) return undefined;
  const l = line.toLowerCase();
  // A summary line with numbers is not a heading.
  if (/\d\s*(?:%|stk|stykk|punkt)/.test(l)) return undefined;
  const grades = new Set<string>();
  for (const m of l.matchAll(
    /\btg ?[-:]? ?([0-3]|iu)\b|\btilstandsgrad ([0-3]|iu)\b|\btgiu\b/g,
  ))
    grades.add(m[1] ?? m[2] ?? "iu");
  if (grades.size !== 1) return undefined;
  const g = [...grades][0];
  const looksLikeHeading =
    /:\s*(?:ingen\.?)?$/.test(l) || // ends with a colon
    new RegExp(`^(?:tg ?-?${g}|tilstandsgrad ${g})\\b[^.]{0,60}$`).test(l); // "TG3 - Store eller alvorlige avvik"
  if (!looksLikeHeading) return undefined;
  return g === "2" ? 2 : g === "3" ? 3 : "other";
}

const ITEM_PREFIX = /^(?:[-–•·*]\s+|vurdering av avvik\s*:\s*|avvik\s*:\s*)/i;
const CONTINUATION =
  /^(?:konsekvens\s*\/\s*tiltak|konsekvens|tiltak|anbefalt tiltak|kostnadsestimat|utbedringskostnad|årsak)\s*:/i;
const NONE_FOUND =
  /^(?:det ble ikke funnet noen (?:punkter|avvik)|ingen\.?$|ingen (?:punkter|forhold|bygningsdeler|avvik)\b)/i;

/** Headings of sections that follow the grade lists and carry no grade. */
const OTHER_SECTION =
  /^(?:helse, miljø og sikkerhet|hms\b|forhold som (?:åpenbart )?kan medføre fare|konstruksjoner som ikke er undersøkt|ikke undersøkt|uten angitt tilstandsgrad|øvrige opplysninger|andre forhold)/i;

interface Block {
  grade: Grade;
  items: string[];
  /** Ended at another heading or the end of a section, not in the middle of prose. */
  clean: boolean;
  none: boolean;
  /** Plain sentences listed under one building part: several findings for
   *  one graded item, not several items. We can't count those. */
  split: boolean;
}

/** "Part: finding", "Part | finding", or a short part name on its own. */
const labelled = (text: string) =>
  /^[^:|.]{2,70}(?::|\s\|)\s/.test(text) ||
  (text.length <= 70 && !/[.!?]$/.test(text));

function quote(title: string | undefined, text: string): string {
  // EiendomsMegler 1 writes "Part | finding".
  let s = text
    .replace(ITEM_PREFIX, "")
    .trim()
    .replace(/\s+\|\s+/, ": ");
  if (title && !s.toLowerCase().startsWith(title.toLowerCase()))
    s = `${title}: ${s}`;
  if (s.length > MAX_QUOTE) {
    const cut = s.slice(0, MAX_QUOTE);
    const stop = cut.lastIndexOf(". ");
    s =
      (stop > 80 ? cut.slice(0, stop + 1) : cut.replace(/\s+\S*$/, "")) +
      (stop > 80 ? "" : " …");
  }
  return s;
}

/** Lists under grade headings, within one section of the listing text. */
function blocksIn(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let cur: Block | undefined;
  let title: string | undefined;
  /** Unlabelled sentences seen under the current part name. */
  let underTitle = 0;
  /** The current list is plain "- Part" bullets with no part names between them. */
  let bare = false;
  /** The previous line was a "- Part" bullet with no part name above it. */
  let afterBullet = false;
  const close = (clean: boolean) => {
    if (cur) {
      cur.clean = clean;
      blocks.push(cur);
    }
    cur = undefined;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = headingGrade(line);
    if (h !== undefined) {
      close(true);
      if (h !== "other") {
        cur = {
          grade: h,
          items: [],
          clean: false,
          none: /:\s*ingen\.?$/i.test(line),
          split: false,
        };
      }
      title = undefined;
      afterBullet = false;
      underTitle = 0;
      bare = false;
      continue;
    }
    if (!cur) continue;
    if (NONE_FOUND.test(line.replace(ITEM_PREFIX, "").trim())) {
      if (!cur.items.length) cur.none = true;
      continue;
    }
    // "- Vinduer" then "Avvik: ...": the finding for the bullet above, not a new item.
    if (afterBullet && !/^[-–•·*]/.test(line) && ITEM_PREFIX.test(line)) {
      afterBullet = false;
      bare = false;
      continue;
    }
    afterBullet = false;
    if (ITEM_PREFIX.test(line)) {
      if (/^ingen\.?$/i.test(line.replace(ITEM_PREFIX, "").trim())) {
        if (!cur.items.length) cur.none = true;
        continue;
      }
      const own = line.replace(ITEM_PREFIX, "").trim();
      // "- Vinduer:" introduces a description below it: not a bare list.
      const plain = !title && /^[-–•·*]/.test(line) && !/:$/.test(line);
      if (!cur.items.length) bare = plain;
      else if (!plain) bare = false;
      // "Vurdering av avvik:" and "Avvik:" introduce one finding per part.
      if (title && /^[-–•·*]/.test(line) && !labelled(own) && ++underTitle > 1)
        cur.split = true;
      if (cur.items.length < MAX_ITEMS) cur.items.push(quote(title, line));
      afterBullet = !title && /^[-–•·*]/.test(line);
      continue;
    }
    if (CONTINUATION.test(line)) continue;
    // After a bare list, anything that isn't a bullet ends it: a heading such
    // as "Helse, miljø og sikkerhet" or the agent's prose. Unless more bullets
    // follow straight after, which means descriptions sit between the items
    // and we can't tell where the list ends.
    if (bare && cur.items.length) {
      // Do more bullets follow before the next grade heading?
      let resumes = false;
      for (const next of lines.slice(i + 1)) {
        if (headingGrade(next) !== undefined) break;
        if (ITEM_PREFIX.test(next)) {
          resumes = true;
          break;
        }
      }
      // A section that is clearly not about TG2/TG3 ends the list.
      const otherSection = line.length <= 90 && OTHER_SECTION.test(line);
      close(otherSection || !resumes);
      continue;
    }
    // A short line without a full stop names the building part for the items below it.
    if (line.length <= 70 && !/[.!?]$/.test(line)) {
      title = line.replace(/:$/, "");
      underTitle = 0;
      continue;
    }
    // Prose we don't recognise: the list is over, or it isn't a list at all.
    close(false);
  }
  close(true);
  return blocks;
}

/** "- TG3: Vanntett sjikt, membran og sluk" - a grade on each item line. */
function inlineItems(lines: string[], n: Grade): string[] {
  const out: string[] = [];
  const re = new RegExp(`^[-–•·*]\\s*${tg(n)}\\s*:\\s*(.+)$`, "i");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const next = lines[i + 1];
    const detail =
      next && !/^[-–•·*]\s/.test(next) && !headingGrade(next) ? next : "";
    out.push(quote(m[1].trim(), detail || m[1]));
  }
  return out;
}

const agree = (vals: number[]): number | undefined =>
  vals.length && vals.every((v) => v === vals[0]) ? vals[0] : undefined;

/**
 * Parses the listing's text sections (HTML strings, one per section).
 * Returns undefined unless at least the TG3 picture is clear.
 */
export function parseCondition(
  sections: string[],
): ConditionSummary | undefined {
  const stated: Record<Grade, number[]> = { 2: [], 3: [] };
  const shares: Record<Grade, number[]> = { 2: [], 3: [] };
  const listed: Record<Grade, Block[]> = { 2: [], 3: [] };
  const inline: Record<Grade, string[]> = { 2: [], 3: [] };
  let allOne = false;
  /** Each list we've seen, and the section it was in. */
  const seenBlocks = new Map<string, number>();
  /** Which grades already have a list in which section. */
  const ownLists = new Set<string>();

  for (const [si, html] of sections.entries()) {
    if (typeof html !== "string" || !/tg|tilstandsgrad/i.test(html)) continue;
    const lines = htmlToLines(html);
    for (const line of lines) {
      if (allGradeOne(line)) allOne = true;
      for (const n of GRADES) {
        stated[n].push(...statedCounts(line, n));
        const s = statedShare(line, n);
        if (s !== undefined) shares[n].push(s);
      }
    }
    for (const b of blocksIn(lines)) {
      // Agents often repeat the same summary in two sections of the listing.
      // The same list twice within one section is something else, usually one
      // list per flat type in a new building, and we can't tell which applies.
      const sig = `${b.grade}|${b.none}|${b.items.join("\n")}`;
      const seenIn = b.items.length ? seenBlocks.get(sig) : undefined;
      if (seenIn !== undefined && seenIn !== si) continue;
      if (seenIn === si) b.clean = false;
      // Two different lists for one grade in one section: one per flat or
      // building, and we can't tell which one is for sale.
      if (
        b.items.length &&
        ownLists.has(`${si}|${b.grade}`) &&
        seenIn === undefined
      )
        b.clean = false;
      if (b.items.length) ownLists.add(`${si}|${b.grade}`);
      seenBlocks.set(sig, si);
      listed[b.grade].push(b);
    }
    for (const n of GRADES)
      for (const x of inlineItems(lines, n))
        if (!inline[n].includes(x)) inline[n].push(x);
  }

  const out: ConditionSummary = {};
  let items: string[] | undefined;
  for (const n of GRADES) {
    const counts = [...stated[n]];
    if (allOne) counts.push(0);
    // Lists only count when they are bounded by headings on both sides.
    const clean = listed[n].filter((b) => b.clean && !b.split);
    const unclear = listed[n].some((b) => !b.clean || b.split);
    const fromLists =
      clean.length && !unclear
        ? clean.reduce((a, b) => a + b.items.length, 0)
        : undefined;
    const listSaysNone =
      clean.length > 0 &&
      !unclear &&
      clean.every((b) => b.none && !b.items.length);
    const listedItems = clean.flatMap((b) => b.items);
    let count = agree(counts);
    if (counts.length && count === undefined) continue; // the text contradicts itself
    if (count === undefined) {
      if (inline[n].length) count = inline[n].length;
      else if (listSaysNone) count = 0;
      else if (fromLists !== undefined && fromLists > 0) count = fromLists;
    }
    if (count !== undefined) out[n === 3 ? "tg3" : "tg2"] = count;
    else {
      const share = agree(shares[n]);
      if (share !== undefined) out[n === 3 ? "tg3Pct" : "tg2Pct"] = share;
    }
    if (n === 3) {
      const candidates = inline[3].length
        ? inline[3]
        : !unclear
          ? listedItems
          : [];
      // Quote the items only when they match a stated count, or nothing was stated.
      if (
        candidates.length &&
        (out.tg3 === undefined || out.tg3 === candidates.length)
      )
        items = candidates;
    }
  }
  if (out.tg3 === undefined && out.tg3Pct === undefined) return undefined;
  out.v = CONDITION_VERSION;
  // Quote the list only when it is the whole list: its length is the count.
  if (
    items?.length &&
    items.length <= MAX_QUOTED &&
    (out.tg3 === undefined || out.tg3 === items.length) &&
    (out.tg3 ?? 1) > 0
  )
    out.tg3Items = items;
  return out;
}
