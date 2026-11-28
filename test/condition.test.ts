import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The parser stays tested while the feature is switched off (src/lib/flags.ts).
vi.mock("../src/lib/flags", () => ({ LISTING_TEXT_WARNINGS: true }));
import {
  CONDITION_VERSION,
  htmlToLines,
  parseCondition as parseWithVersion,
  readCondition,
} from "../src/lib/finn/condition";

/** The summary without its parser version stamp, to keep expectations short. */
function parseCondition(sections: string[]) {
  const c = parseWithVersion(sections);
  if (!c) return c;
  expect(c.v).toBe(CONDITION_VERSION);
  const { v: _, ...rest } = c;
  return rest;
}
import { parseListing } from "../src/lib/finn/parse-listing";

/**
 * Text sections of 23 live Oslo-area listings (19 Nov 2026), only the
 * sections that mention condition grades. One entry per listing, many
 * estate agents. Expected values were counted by hand from the text.
 *
 * The agents' texts are theirs, so this corpus is not in the repository.
 * Maintainers who have it put it in test/corpus/ (git-ignored); without it
 * these tests are skipped and the hand-written phrasings below still run.
 */
const CORPUS = join(__dirname, "corpus", "condition-samples.json");
const samples: { finnkode: string; broker: string; sections: string[] }[] =
  existsSync(CORPUS) ? JSON.parse(readFileSync(CORPUS, "utf8")) : [];
const sample = (id: string) => {
  const s = samples.find((x) => x.finnkode === id);
  if (!s) throw new Error(`no sample ${id}`);
  return parseCondition(s.sections);
};
const fixture = (name: string) =>
  readFileSync(join(__dirname, "fixtures", name), "utf8");

describe.skipIf(!samples.length)("parseCondition on live listings, per estate agent", () => {
  it('DNB Eiendom: counts the items under each "har følgende fått tilstandsgrad N" heading', () => {
    const c = sample("460645689");
    expect(c).toMatchObject({ tg3: 8, tg2: 27 });
    expect(c?.tg3Items).toHaveLength(8);
    expect(c?.tg3Items?.[0]).toMatch(
      /^Veggkonstruksjon: Det er ingen eller liten lufting/,
    );
    expect(sample("481241192")).toMatchObject({ tg3: 1, tg2: 24 });
  });

  it('DNB Eiendom: "tilstandsgrad 1, TG1, på alle punkter" means no TG2 or TG3', () => {
    expect(sample("481201187")).toEqual({ tg3: 0, tg2: 0 });
  });

  it("DNB Eiendom: stays silent when the TG3 list runs into other text", () => {
    expect(sample("474732444")).toBeUndefined();
  });

  it("Frem: reads the summary table, not the item list", () => {
    expect(sample("465597174")).toEqual({ tg3: 4, tg2: 39 });
  });

  it('Frem: "TG2, antall 7" and an empty TG3 list', () => {
    expect(sample("477262427")).toEqual({ tg3: 0, tg2: 7 });
  });

  it('Partners: "(TG2, totalt 12 stk.), (TG3, totalt 0 stk.)"', () => {
    expect(sample("481243998")).toEqual({ tg3: 0, tg2: 12 });
  });

  it('Proaktiv: "totalt (0) stk. TG3, (7) stk. TG2"', () => {
    expect(sample("478252403")).toEqual({ tg3: 0, tg2: 7 });
  });

  it('Nordvik: "TG3 Store avvik - 0 punkter"', () => {
    expect(sample("477752338")).toEqual({ tg3: 0, tg2: 0 });
  });

  it("DS Mekleriet: only shares are given, so only shares are shown", () => {
    expect(sample("444982163")).toEqual({ tg3Pct: 3, tg2Pct: 42 });
  });

  it("Krogsveen: TG3 list bounded by headings is counted and quoted; TG2 falls back to its share", () => {
    const c = sample("473244246");
    expect(c).toMatchObject({ tg3: 5, tg2Pct: 27 });
    expect(c?.tg2).toBeUndefined();
    expect(c?.tg3Items?.[0]).toMatch(
      /^Våtrom - Baderom kjeller: Helhetsvurdering:/,
    );
    expect(sample("481264456")).toMatchObject({ tg3: 1 });
  });

  it("Krogsveen: silent when the lists have no clear end", () => {
    expect(sample("476577412")).toBeUndefined();
  });

  it('Eie: "Ingen forhold har fått tildelt tilstandsgrad 3"', () => {
    expect(sample("475490567")).toEqual({ tg3: 0, tg2: 0 });
  });

  it('Eie: "Boligen har fått følgende TG3: INGEN"', () => {
    expect(sample("481311405")).toEqual({ tg3: 0 });
  });

  it('Emera: a TG3 list with the single item "- Ingen"', () => {
    expect(sample("477590192")).toEqual({ tg3: 0 });
  });

  it('Aktiv: "Ingen forhold er vurdert til TG 3 og TG IU"', () => {
    expect(sample("481259555")).toEqual({ tg3: 0 });
  });

  it("Aktiv: silent when items run into other text", () => {
    expect(sample("481268262")).toBeUndefined();
  });

  it('Privatmegleren: one "- TG3: part" line per item', () => {
    const c = sample("481265859");
    expect(c).toMatchObject({ tg3: 2, tg2: 24 });
    expect(c?.tg3Items?.[0]).toMatch(/^Vanntett sjikt, membran og sluk: /);
  });

  it("Privatmegleren: silent on lists without item markers", () => {
    expect(sample("467316842")).toBeUndefined();
    expect(sample("481261220")).toBeUndefined();
  });

  it('EiendomsMegler 1: "- Part | finding" items, quoted as "Part: finding"', () => {
    const c = sample("481275942");
    expect(c).toMatchObject({ tg3: 7, tg2: 28 });
    expect(c?.tg3Items?.[0]).toMatch(
      /^Takkonstruksjon\/Loft: Det er registrert fuktskjolder/,
    );
    expect(sample("481310672")).toMatchObject({ tg3: 3, tg2: 15 });
  });

  it("counts a summary the agent repeats in two sections only once", () => {
    // EiendomsMegler 1 and Webmegler put the same TG list in "Om boligen" and again further down.
    expect(sample("480861746")).toMatchObject({
      tg3: 4,
      tg3Items: expect.any(Array),
    });
    expect(sample("480861746")?.tg3Items).toHaveLength(4);
    expect(sample("478552213")).toMatchObject({ tg3: 5 });
    expect(sample("478552213")?.tg3Items).toEqual([
      "Takktekking",
      "Nedløp og beslag",
      "Balkongar/terrasser",
      "Etasjeskille/golv mot grunn",
      "Bad/vaskerom/kjøkken",
    ]);
    expect(sample("479299962")).toEqual({ tg3: 15, tg2: 19 });
  });

  it('EiendomsMegler 1: the TG2 list ends at "Helse, miljø og sikkerhet", whose bullets are not TG2', () => {
    expect(sample("480861746")).toMatchObject({ tg3: 4, tg2: 14 });
    expect(sample("480406522")).toMatchObject({ tg3: 7, tg2: 17 });
  });

  it("Webmegler: a bare TG2 list followed by the agent's own words", () => {
    expect(sample("478552213")).toMatchObject({ tg3: 5, tg2: 10 });
  });

  it('Aktiv: lists that end at a "TG IU" heading or after one item\'s description', () => {
    expect(sample("481331678")).toEqual({
      tg3: 1,
      tg2: 10,
      tg3Items: [
        expect.stringMatching(/^Vinduer: Det er registrert mindre råte/),
      ],
    });
  });

  it("stays silent when each item has its description below it", () => {
    // "- Vinduer:" / prose / "- Overflater gulv:" / prose: we can't see where the list ends.
    expect(sample("478344477")?.tg2).toBeUndefined();
    expect(sample("479896396")).toMatchObject({ tg3: 2 });
    expect(sample("479896396")?.tg2).toBeUndefined();
    expect(sample("477590192")?.tg2).toBeUndefined();
  });

  it('Aktiv: an "Avvik:" line under a bullet is that item\'s finding, not a new item', () => {
    expect(sample("481282635")).toMatchObject({ tg3: 2 });
    expect(sample("481282635")?.tg3Items?.[0]).toMatch(/^Utvendig > Vinduer/);
  });

  it('Aktiv: "- Ingen avvik." under the TG3 heading means no TG3', () => {
    expect(sample("481312286")).toEqual({ tg3: 0, tg2: 2 });
  });

  it('Nordvik: "- Ingen punkter" means no TG3', () => {
    expect(sample("481259948")).toEqual({ tg3: 0, tg2: 5 });
  });

  it('DNB: a list ends at "Helse, miljø og sikkerhet uten angitt tilstandsgrad"', () => {
    expect(sample("480886365")).toMatchObject({ tg3: 3, tg2: 22 });
  });

  it("stays silent on TG2 when one section lists it separately for each flat or building", () => {
    expect(sample("464833659")).toMatchObject({ tg3: 2 });
    expect(sample("464833659")?.tg2).toBeUndefined();
    expect(sample("327050120")?.tg2).toBeUndefined();
  });

  it("quotes every TG3 item when there are more than twelve, so the list matches the count", () => {
    const c = sample("480406522");
    expect(c?.tg3).toBe(7);
    expect(c?.tg3Items).toHaveLength(7);
  });

  it("never claims a count for any sample that it cannot back up", () => {
    for (const s of samples) {
      const c = parseCondition(s.sections);
      if (!c) continue;
      expect(c.tg3 != null || c.tg3Pct != null).toBe(true);
      if (c.tg3Items)
        expect(c.tg3 == null || c.tg3 === c.tg3Items.length).toBe(true);
      if (c.tg3Items)
        expect(new Set(c.tg3Items).size === c.tg3Items.length).toBe(true);
    }
  });
});

describe("parseCondition on hand-written phrasings", () => {
  const p = (...html: string[]) => parseCondition(html);

  it('reads "- Ingen punkter" under a TG3 heading as none, not as one item', () => {
    expect(
      p(
        "Bygningsdeler som har fått TG3:<br>- Ingen punkter<br>Bygningsdeler som har fått TG2:<br>- Tak<br>- Vinduer<br>Oppvarming:",
      ),
    ).toEqual({ tg3: 0, tg2: 2 });
  });

  it("stays silent when a part heading splits a bare list and more bullets follow", () => {
    const c = p(
      "TG2:<br>- Taktekking<br>- Vinduer<br>Innvendig:<br>- Bad<br>- Kjøkken<br>TG3:<br>- Krypkjeller",
    );
    expect(c?.tg3).toBe(1);
    expect(c?.tg2).toBeUndefined();
  });

  it("stays silent when bullets resume after a long description", () => {
    const prose = Array.from(
      { length: 9 },
      (_, i) => `Setning nummer ${i + 1} om badet.`,
    ).join("<br>");
    expect(
      p(
        `Bygningsdeler med TG3:<br>- Bad<br>${prose}<br>- Vaskerom<br>Oppvarming:`,
      ),
    ).toBeUndefined();
  });

  it('Nordvik style "- 3 stykk"', () => {
    expect(
      p(
        "TG3 (Store eller alvorlige avvik) - 3 stykk<br>TG2 (Avvik som kan kreve tiltak) - 14 stykk",
      ),
    ).toEqual({ tg3: 3, tg2: 14 });
  });

  it("drops a grade when the text contradicts itself", () => {
    expect(
      p(
        "Oppsummering (TG3, totalt 2 stk.)<br>Det er registrert totalt (4) stk. TG3",
      ),
    ).toBeUndefined();
  });

  it("ignores the legend that explains what each grade means", () => {
    expect(
      p(
        "TG0: Ingen avvik.<br>TG1: Mindre avvik.<br>TG2: Vesentlige avvik.<br>TG3: Store eller alvorlige avvik.",
      ),
    ).toBeUndefined();
  });

  it('ignores "TG2" mentioned inside a sentence', () => {
    expect(
      p(
        "Badet har fått TG2 på grunn av alder. Ellers er det TG3 på drenering, se rapporten.",
      ),
    ).toBeUndefined();
  });

  it("does not count several findings for one part as several TG3 items (reported 20 Nov)", () => {
    // Shape of the listing in Lars's screenshot: "18 × TG3" came from counting
    // every sentence under "Våtrom - bad 1. etasje" as its own item.
    const html = [
      "Tilstandsgrader:",
      "TG3:",
      "Våtrom - bad 1. etasje",
      "- Badet fremstår i all hovedsak med overflater, membranløsninger og tettesjikt fra byggeår (1980).",
      "- Våtrommet har overskredet sin normale forventede levetid med god margin. Overflatene bærer preg av slitasje og alder og det er riss i fuger og overganger, samt ufagmessige løsninger.",
      "- Røropplegget med sluk har overskredet sin normale forventede levetid med god margin.",
      "Våtrom - vaskerom",
      "- Rommet har ikke sluk.",
      "- Det er ikke fremlagt dokumentasjon.",
      "TG2:",
      "- Taktekking: Mer enn halvparten av brukstiden er passert.",
    ].join("<br>");
    expect(p(html)).toBeUndefined();
    // With a stated count the summary still shows, but the split list is not quoted.
    const c = p("Det er registrert totalt (2) stk. TG3.<br>" + html);
    expect(c?.tg3).toBe(2);
    expect(c?.tg3Items).toBeUndefined();
  });

  it("still counts one finding per part", () => {
    const c = p(
      [
        "TG3:",
        "Våtrom - bad 1. etasje",
        "- Våtrommet har passert forventet levetid.",
        "Våtrom - vaskerom",
        "- Rommet har ikke sluk.",
        "TG2:",
      ].join("<br>"),
    );
    expect(c).toMatchObject({ tg3: 2 });
    expect(c?.tg3Items).toEqual([
      "Våtrom - bad 1. etasje: Våtrommet har passert forventet levetid.",
      "Våtrom - vaskerom: Rommet har ikke sluk.",
    ]);
  });

  it("says nothing about text without grades", () => {
    expect(p("Pen leilighet med balkong.")).toBeUndefined();
    expect(p()).toBeUndefined();
  });

  it('does not count "Ingen avvik" text as zero TG2 when TG2 is not named', () => {
    expect(p("Ingen avvik fra godkjente tegninger.")).toBeUndefined();
  });
});

describe("stored summaries from an older parser", () => {
  it("are ignored, so a count we no longer stand behind disappears", () => {
    expect(readCondition({ tg3: 18 })).toBeUndefined();
    expect(readCondition({ v: 1, tg3: 18 })).toBeUndefined();
    expect(readCondition({ v: CONDITION_VERSION, tg3: 2 })).toEqual({
      v: CONDITION_VERSION,
      tg3: 2,
    });
  });
});

describe("htmlToLines", () => {
  it("splits on breaks and block tags and decodes entities", () => {
    expect(
      htmlToLines(
        "<b>Våtrom &gt; Bad</b><br />TG2&nbsp;&#61; ja<ul><li>én</li><li>to</li></ul>",
      ),
    ).toEqual(["Våtrom > Bad", "TG2 = ja", "én", "to"]);
  });
});

describe("parseListing reads the condition report from the page", () => {
  it("sold fixture: counts and quotes", () => {
    const f = parseListing(fixture("sold-ad.html"), "buy");
    expect(f.condition).toMatchObject({ tg3: 2, tg2: 20 });
    expect(f.condition?.tg3Items).toHaveLength(2);
    expect(f.prospectusUrl).toMatch(/^https:\/\/megler\.example\//);
  });

  it("buy fixture: the agent only mentions the report in prose, so nothing is claimed", () => {
    const f = parseListing(fixture("buy-ad.html"), "buy");
    expect(f.condition).toBeUndefined();
    expect(f.prospectusUrl).toMatch(/^https:\/\/megler\.example\//);
  });

  it("rentals have neither", () => {
    const f = parseListing(fixture("rent-ad.html"), "rent");
    expect(f.condition).toBeUndefined();
    expect(f.prospectusUrl).toBeUndefined();
  });
});
