/**
 * Reads a listing's description for things that will change the monthly
 * shared costs later: an interest-only period on the shared debt that ends,
 * an announced rise in felleskostnader, or work the housing association has
 * decided on. Brokers write this in free text, so the rule is strict: only
 * sentences we recognise with confidence become a note, each note quotes the
 * broker's own sentence, and anything vague ("kan bli justert", "eventuell
 * renteøkning") is left out. No confident match means no note.
 *
 * Patterns were written against real descriptions from finn.no (see
 * test/shared-costs.test.ts).
 */

export type CostNoteKind = 'interestOnly' | 'costRise' | 'plannedWork';

export interface CostNote {
  kind: CostNoteKind;
  /** The sentence from the listing, as the broker wrote it. */
  quote: string;
  /** interestOnly: the year the interest-only period ends, when stated. */
  endYear?: number;
  /** interestOnly: the exact end date (YYYY-MM-DD), when stated. */
  endDate?: string;
  /** interestOnly: how many years it lasts, when that is all we know. */
  years?: number;
  /** interestOnly: more sentences from the listing about the same thing. */
  more?: string[];
  /** costRise: the rise in percent, when stated. */
  pct?: number;
  /** costRise: true when the sentence is about the shared debt, not the monthly fee. */
  debt?: boolean;
}

type Json = Record<string, any>;

/** The listing's free text (all description sections) as plain text. */
export function descriptionFromAd(ad: Json | undefined): string {
  if (!ad || typeof ad !== 'object') return '';
  const parts: string[] = [];
  const add = (v: unknown) => typeof v === 'string' && v.trim() && parts.push(v);
  if (Array.isArray(ad.generalText)) for (const g of ad.generalText) add(g?.textUnsafe ?? g?.text);
  if (Array.isArray(ad.propertyInfo)) for (const p of ad.propertyInfo) add(p?.content);
  if (!parts.length) add(ad.summaryUnsafe ?? ad.description);
  return htmlToText(parts.join('\n'));
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—' };

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(p|li|div|ul|ol|h\d|tr)>|<li[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t  ]+/g, ' ')
    .replace(/ *\n */g, '\n');
}

/** Words that end in a full stop without ending the sentence. */
const ABBREV = /(?:\b(?:ca|bl\.a|bla|iht|ift|jf|jfr|pr|nr|mnd|kr|evt|inkl|ekskl|f\.eks|ev|osv|mht|vedr|tlf|gnr|bnr|snr|ref|st|stk|kl|dvs|etc|mv|m\.m|o\.l|bl|ihht|tom|t\.o\.m|f\.o\.m))\.$/i;

/** Splits text into sentences, keeping "ca. 40 m²" and "1. januar" whole. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    let start = 0;
    const re = /[.!?]+(?=\s+["«(]?[A-ZÆØÅ0-9-])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const end = m.index + m[0].length;
      const head = line.slice(start, end);
      // "1. januar", "kr 31 443,-." style numbers and abbreviations don't end a sentence.
      if (ABBREV.test(head) || /(^|\s)\d{1,2}\.$/.test(head)) continue;
      out.push(head.trim());
      start = end;
    }
    const rest = line.slice(start).trim();
    if (rest) out.push(rest);
  }
  return out.map((s) => s.replace(/^(?:[-•·*–]|\d{1,2}\.)\s+/, '').trim()).filter((s) => s.length > 3);
}

const NUM_WORDS: Record<string, number> = {
  to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, tolv: 12, femten: 15, tjue: 20, tyve: 20,
};
const yearsNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM_WORDS[s.toLowerCase()]);

/**
 * Builds a case-insensitive regex in which `\b` knows Norwegian letters.
 * (JavaScript's own `\b` treats æ, ø and å as non-letters, so `\bøke` would
 * never match "øke" but would match inside "søkes".)
 */
const UB = String.raw`(?:(?<![\p{L}\d])(?=[\p{L}\d])|(?<=[\p{L}\d])(?![\p{L}\d]))`;
const w = (src: string) => new RegExp(src.replaceAll('\\b', UB), 'iu');
const N = String.raw`(\d{1,2}|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|tolv|femten|tjue|tyve)`;

const AVDRAGSFRI = w(String.raw`avdragsfri`);
/** Interest-only offers that are about the buyer's own loan, not the shared debt. */
const NOT_SHARED = w(String.raw`mellomfinansier|\bditt (bolig)?lån|\bboliglånet ditt|\begen bank|finansieringsbevis`);
const NEGATED = w(String.raw`\b(ikke|ingen|uten)\b[^.]{0,40}avdragsfri`);
const KR_AMOUNT = w(String.raw`\bkr\.?\s*\d[\d  .]{2,}|\d[\d  .]{2,}\s*(kr|,-)`);

const IO_RANGE = w(String.raw`avdragsfri\w*[^.\d]{0,30}\d{1,2}\.\d{1,2}\.(20\d\d)\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(20\d\d)`);
const IO_UNTIL = w(
  String.raw`avdragsfri\w*\s+(?:\p{L}+\s+){0,3}?(?:frem til|fram til|til og med|t\.o\.m\.?|ut|til)\s+(?:(\d{1,2})\.\s*(\d{1,2})\.\s*|\d{1,2}\.\s*\p{L}+\s+|\p{L}+\s+)?(20\d\d)\b`,
);
const IO_YEARS = [
  // "10 års avdragsfrihet", "fem års avdragsfrihet"
  w(String.raw`\b${N}\s*års?\s+avdragsfri`),
  // "avdragsfri i 5 år", "avdragsfri i hele 10 år", "avdragsfri de første 10 årene"
  w(String.raw`avdragsfri\w*\s+(?:i\s+)?(?:hele\s+|de\s+første\s+|dei\s+første\s+)?${N}\s*år`),
  // "de 10 første årene er avdragsfrie", "dei første 10 åra er avdragsfrie"
  w(String.raw`\b(?:de|dei)\s+(?:første\s+)?${N}\s+(?:første\s+)?år(?:ene|a)?\s+(?:er|vil være|blir)\s+avdragsfri`),
  // "avdragsfri periode år 1-5"
  w(String.raw`avdragsfri\w*\s+periode\s+år\s+1\s*[-–]\s*(\d{1,2})\b`),
];
/** "etter avdragsfri periode (fra år 6)" */
const IO_FROM_YEAR = w(String.raw`etter\s+(?:endt\s+|den\s+)?avdragsfri\w*(?:\s+periode)?\s*\(?\s*fra\s+år\s+(\d{1,2})\b`);
const IO_AFTER = w(String.raw`etter\s+(?:endt\s+|den\s+)?avdragsfri`);

function interestOnly(s: string, year: number): CostNote | undefined {
  if (!AVDRAGSFRI.test(s) || NOT_SHARED.test(s) || NEGATED.test(s)) return undefined;
  const note: CostNote = { kind: 'interestOnly', quote: s };
  // "Avdragsfrihet periode: 02.09.2024-31.12.2026"
  const range = s.match(IO_RANGE);
  if (range) {
    const [, , d, m, y] = range;
    if (Number(y) < year) return undefined;
    return { ...note, endYear: Number(y), endDate: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` };
  }
  // "avdragsfrie frem til 2045", "avdragsfri til 1.1.2028", "avdragsfritt ut 2027"
  const until = s.match(IO_UNTIL);
  if (until) {
    const [, d, m, y] = until;
    if (Number(y) < year) return undefined;
    return { ...note, endYear: Number(y), ...(d && m ? { endDate: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` } : {}) };
  }
  for (const r of IO_YEARS) {
    const m = s.match(r);
    const years = m ? yearsNum(m[1]) : undefined;
    if (years && years > 0 && years <= 30) return { ...note, years };
  }
  const from = s.match(IO_FROM_YEAR);
  if (from && Number(from[1]) > 1) return { ...note, years: Number(from[1]) - 1 };
  // "renter og avdrag etter avdragsfrihet: 40 432 kr per måned": a stated cost afterwards.
  if (IO_AFTER.test(s) && KR_AMOUNT.test(s)) return note;
  return undefined;
}

/** How much a note tells: an end year beats a cost afterwards beats a number of years. */
function specificity(n: CostNote): number {
  return (n.endYear ? 4 : 0) + (KR_AMOUNT.test(n.quote) && /felleskost/i.test(n.quote) ? 2 : 0) + (n.years ? 1 : 0);
}

const COST = String.raw`felleskost\w*|fellesutgift\w*|kapitalkost\w*|husleien`;
const DEBT = String.raw`fellesgjeld\w*`;
const RISE_SRC = String.raw`\b(øke[rs]?|økning\w*|økte?|heve[rs]?|heving|stige[r]?|justeres opp|oppjuster\w*)\b`;
const COST_WORD = w(String.raw`\b(${COST})\b`);
const DEBT_WORD = w(String.raw`\b(${DEBT})\b`);
const RISE = w(RISE_SRC);
/** The cost word and the rise word close together, in either order. */
const RISE_NEAR = w(String.raw`\b(${COST}|${DEBT})\b[^.]{0,60}${RISE_SRC}|${RISE_SRC}[^.]{0,40}\b(${COST}|${DEBT})\b`);
/** Hedges and boilerplate: the broker says it could happen, not that it will. */
const HEDGE = w(
  String.raw`\b(kan|kunne|eventuel\w*|evt|dersom|hvis|om det|ved en|normalt|vanligvis|generelt|konsumpris\w*|kpi|prisstigning|renteøkning\w*|renteendring\w*|rentenivå\w*|besparelse\w*|ikke|ingen|forbehold\w*|søkes|vurdere\w*)\b`,
);
const PCT = w(String.raw`(\d{1,2}(?:[,.]\d)?)\s*(?:%|prosent)`);
const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const DATE_NUM = /(?<!\d)(\d{1,2})[./](\d{1,2})[./-](20\d\d)(?!\d)/g;
const DATE_WORD = w(String.raw`(?:(\d{1,2})\.\s*)?(${MONTHS.join('|')})\s+(20\d\d)\b`);
const YEAR = /(?<!\d)(20\d\d)(?!\d)/g;

/**
 * The latest date a sentence names, as a month index (year * 12 + month):
 * "01.01.2027", "1. januar 2027", "januar 2027", or a bare year (December).
 */
function latestMonth(s: string): number | undefined {
  const months: number[] = [];
  for (const m of s.matchAll(DATE_NUM)) months.push(Number(m[3]) * 12 + Number(m[2]) - 1);
  const word = new RegExp(DATE_WORD.source, 'giu');
  for (const m of s.matchAll(word)) months.push(Number(m[3]) * 12 + MONTHS.indexOf(m[2].toLowerCase()));
  if (!months.length) for (const m of s.matchAll(YEAR)) months.push(Number(m[1]) * 12 + 11);
  return months.length ? Math.max(...months) : undefined;
}

/** Done already: "har gjennomført flere økninger", "ble økt i 2025". */
const PAST_RISE = w(String.raw`\b(gjennomført|gjennomførte|har økt|ble økt|ble hevet|har hevet|økte i)\b`);

function costRise(s: string, month: number): CostNote | undefined {
  const cost = COST_WORD.test(s);
  const debt = DEBT_WORD.test(s);
  if (!(cost || debt) || !RISE.test(s) || !RISE_NEAR.test(s) || HEDGE.test(s) || PAST_RISE.test(s)) return undefined;
  // A stated date in the past is history, not a warning.
  const when = latestMonth(s);
  if (when !== undefined && when < month) return undefined;
  const note: CostNote = { kind: 'costRise', quote: s };
  const pct = s.match(PCT);
  if (pct) note.pct = Number(pct[1].replace(',', '.'));
  if (!cost && debt) note.debt = true;
  return note;
}

const ASSOCIATION = w(String.raw`\b(borettslag\w*|sameie\w*|styret|generalforsamling\w*|boligselskap\w*|årsmøte\w*|sameiermøte\w*)\b`);
const WORK = w(
  String.raw`rehabiliter\w*|renover\w*|oppgrader\w*|utskift\w*|stambytte\w*|rørfornying\w*|fasade\w*|\btak(et)?\b|taktekking|vinduer|balkong\w*|\bheis\w*|drenering\w*|\bpipe\w*|etterisoler\w*|ventilasjon\w*|vedlikeholdsprosjekt\w*|\bvann og avløp\b`,
);
const DECIDED = w(
  String.raw`\b(planlagt|planlegger|planlegges|vedtatt|vedtok|besluttet|bestemt|vil bli|vil starte|starter|igangsatt|igangsettes|pågår|pågående|under rehabilitering|under oppgradering|under arbeid)\b`,
);
/** Work already done, or a sales line about not needing any. */
const DONE = w(
  String.raw`\b(har nylig|har gjennomgått|gjennomgått|ble\s+(\p{L}+\s+)?(rehabilitert|renovert|utført|skiftet|byttet|oppgradert)|er\s+(nylig\s+)?(rehabilitert|renovert|skiftet|byttet|utført|oppgradert|ferdigstilt)|ferdigstilt|fullført|ingen utgifter|ikke planlagt|ingen planer|ingen kjente)\b`,
);
const ZONING = w(String.raw`regulering|kommuneplan|arealplan`);
/** House rules for owners ("Dersom ny eier ønsker å renovere badet, må styret kontaktes"), not the association's plans. */
const OWNER_RULE = w(
  String.raw`\b(dersom|hvis|eventuel\w*|ønsker|godkjenn\w*|ansvar\w*|varsles|kontaktes|søke om|andelseier\w*|seksjonseier\w*|ny eier|kjøper)\b`,
);

function plannedWork(s: string, year: number): CostNote | undefined {
  if (!ASSOCIATION.test(s) || !WORK.test(s) || !DECIDED.test(s) || DONE.test(s) || ZONING.test(s) || OWNER_RULE.test(s)) return undefined;
  // Old years mean old news.
  const years = [...s.matchAll(/(?<!\d)(19\d\d|20\d\d)(?!\d)/g)].map((m) => Number(m[1]));
  if (years.length && Math.max(...years) < year) return undefined;
  return { kind: 'plannedWork', quote: s };
}

const MAX_QUOTE = 320;
const ABOUT_REPAYMENT = w(String.raw`avdrag|nedbetal`);

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\d]+/gu) ?? []);
/** Brokers repeat themselves with small changes ("Rehabiliteringen vil …" / "Rehabilitering vil …"). */
function nearDuplicate(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  let both = 0;
  for (const t of x) if (y.has(t)) both++;
  return both / Math.max(1, Math.min(x.size, y.size)) >= 0.8;
}

function shorten(s: string): string {
  return s.length > MAX_QUOTE ? `${s.slice(0, MAX_QUOTE - 1).replace(/\s+\S*$/, '')} …` : s;
}

/** Notes about future shared costs found in a description. */
export function costNotes(text: string, now = new Date()): CostNote[] {
  const year = now.getFullYear();
  const month = year * 12 + now.getMonth();
  const kept: string[] = [];
  let interest: CostNote | undefined;
  const rises: CostNote[] = [];
  const works: CostNote[] = [];
  for (const raw of sentences(text)) {
    // A run-on list, a heading or a question from a form is not a statement we can quote.
    if (raw.length > 600 || raw.trim().endsWith('?') || (raw.split(/\s+/).length < 5 && !/\d/.test(raw))) continue;
    if (kept.some((k) => nearDuplicate(k, raw))) continue;
    const io = interestOnly(raw, year);
    const note = io ?? costRise(raw, month) ?? plannedWork(raw, year);
    if (!note) continue;
    kept.push(raw);
    note.quote = shorten(raw);
    if (io) {
      if (!interest || specificity(io) > specificity(interest)) interest = io;
    } else if (note.kind === 'costRise') rises.push(note);
    else works.push(note);
  }
  // A rise that comes from repaying the shared debt belongs with the
  // interest-only note: one fact, the broker's words for it side by side.
  if (interest) {
    const about = rises.filter((r) => ABOUT_REPAYMENT.test(r.quote));
    if (about.length) interest.more = about.slice(0, 2).map((r) => r.quote);
    for (const r of about) rises.splice(rises.indexOf(r), 1);
  }
  return [...(interest ? [interest] : []), ...rises.slice(0, 2), ...works.slice(0, 2)].slice(0, 4);
}

/** What the shared costs pay for, of the yearly bills Finn lists apart. */
export interface SharedCostCovers {
  /** The felleskostnader include the kommunale avgifter. */
  municipal?: boolean;
  /** The felleskostnader include the eiendomsskatt. */
  estateTax?: boolean;
}

const MUNICIPAL = w(String.raw`\bkommunale?\s+(avg|avgifter|gebyr|gebyrer|utgifter)\b`);
const ESTATE_TAX = w(String.raw`eiendomsskatt`);
/** A clause that puts the bill outside the shared costs: billed apart, on top, paid by each owner, or not included. */
const OUTSIDE = w(
  String.raw`\b(ikke|utenom|separat\w*|tillegg|faktureres|fakturert|direkte|selv|den enkelte|hver enkelt|eier betaler|prognose|ekskl|eksklusiv\w*)\b`,
);
/** A yearly amount on its own ("Kommunale avgifter: kr 7 274 per år") is a bill of its own, unless the clause says it is included. */
const YEARLY = w(String.raw`\b(pr\.?|per)\s+år\b|\bårlig|\bi året\b`);
const INCLUDED = w(String.raw`\b(inkl\w*|inngår|dekker|dekkes|omfatter|består av|herunder|blant annet|bl\.a)\b`);

/**
 * Whether the listing's "Felleskostnader inkluderer" text says the shared
 * costs already pay the kommunale avgifter or the eiendomsskatt. Finn often
 * lists those yearly amounts for apartments whose shared costs cover them, and
 * adding both would count them twice. The text is what the shared costs
 * include, so a mention counts as covered unless its clause says otherwise
 * ("faktureres separat", "kommer i tillegg", "Prognose for kommunale avgifter
 * er kr 7 274"). Nothing is decided without the text.
 */
export function sharedCostCovers(html: string | undefined): SharedCostCovers {
  if (!html || !html.trim()) return {};
  const clauses = sentences(htmlToText(html)).flatMap((s) => s.split(/,?\s+(?:men|unntatt|bortsett fra|med unntak av)\s+/i));
  const covered = (item: RegExp) =>
    clauses.some((c) => item.test(c) && !OUTSIDE.test(c) && (!YEARLY.test(c) || INCLUDED.test(c)));
  return { municipal: covered(MUNICIPAL), estateTax: covered(ESTATE_TAX) };
}
