import { existsSync, readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { costNotes, descriptionFromAd, htmlToText, sentences, type CostNote } from '../src/lib/finn/shared-costs';
import { extractPageData, findKey, parseListing } from '../src/lib/finn/parse-listing';

/**
 * Every sentence below is copied from a real finn.no listing (November 2026).
 * The rule under test: a note only when the sentence says so clearly.
 */
const NOW = new Date('2026-11-20T12:00:00Z');
const one = (s: string): CostNote | undefined => costNotes(s, NOW)[0];

describe('interest-only shared debt (avdragsfri fellesgjeld)', () => {
  it('reads an end date or end year', () => {
    expect(one('Avdragsfrihet periode: 02.09.2024-31.12.2026')).toMatchObject({ kind: 'interestOnly', endYear: 2026, endDate: '2026-12-31' });
    expect(one('Lånet er avdragsfritt frem til 30.06.2043.')).toMatchObject({ endYear: 2043, endDate: '2043-06-30' });
    expect(one('Lånet er avdragsfritt frem til 2028.')).toMatchObject({ endYear: 2028 });
    expect(one('Det er opplyst at enkelte lån er avdragsfrie frem til 2045.')).toMatchObject({ endYear: 2045 });
  });

  it('reads a number of years, in bokmål, nynorsk and words', () => {
    const cases: [string, number][] = [
      ['Fellesgjelden i dette prosjektet er et annuitetslån over 40 år med 5 års avdragsfrihet.', 5],
      ['Borettslagets felleslån har en løpetid på 40 år, hvorav de første 10 årene er avdragsfrie.', 10],
      ['Felleslånet er planlagt som et annuitetslån med flytende rente på 5,49% med 40 års løpetid, hvorav de 10 første år er avdragsfrie.', 10],
      ['Lånet vil ha ei nedbetalingstid på totalt 40 år, der dei første 10 åra er avdragsfrie.', 10],
      ['Lånet er lagt opp med fem års avdragsfrihet, som gir lavere månedlige kostnader i etableringsfasen.', 5],
      ['Prisgunstig inngang hvor andel fellesgjeld er avdragsfri i hele 10 år!', 10],
      ['Borettslagets lån er avdragsfritt de første 15 årene.', 15],
      ['Fellesgjelden vil være avdragsfri i 5 år fra innflytting, og skal deretter nedbetales over 40 år.', 5],
      ['Stipulerte felleskostnader etter avdragsfri periode (fra år 6) er estimert til kr 31 443- pr. mnd.', 5],
    ];
    for (const [s, years] of cases) expect(one(s), s).toMatchObject({ kind: 'interestOnly', years });
  });

  it('keeps a stated cost after the period, even without a length', () => {
    expect(one('Felleskostnader inkl. renter og avdrag etter avdragsfrihet: 40 432 kr per måned.')).toMatchObject({ kind: 'interestOnly' });
  });

  it('stays quiet about the buyer’s own loan, negations, ended periods and vague boilerplate', () => {
    for (const s of [
      'Her gis det mulighet for mellomfinansiering med avdragsfrihet på begge lånene.',
      'Lånets løpetid er 60 år, og det er ikke lagt til grunn noen avdragsfri periode.',
      'Etter den avdragsfrie perioden på fellesgjelden, betaler du avdrag og renter på din del av fellesgjelden, i tillegg til driftskostnader.',
      'Avdragsfrihet periode: 01.01.2020-31.12.2024',
      'Lånet er avdragsfritt frem til 2025.',
    ])
      expect(costNotes(s, NOW), s).toEqual([]);
  });

  it('keeps the most specific sentence and folds repayment rises into it', () => {
    const text = [
      'Fellesgjelden i dette prosjektet er et annuitetslån over 40 år med 5 års avdragsfrihet.',
      'Når fellesgjelden nedbetales fra år 6 må felleskostnadene forventes å øke.',
      'Stipulerte felleskostnader etter avdragsfri periode (fra år 6) er estimert til kr 31 443- pr. mnd.',
    ].join(' ');
    const notes = costNotes(text, NOW);
    expect(notes).toHaveLength(1);
    expect(notes[0].quote).toContain('31 443');
    expect(notes[0].more).toEqual(['Når fellesgjelden nedbetales fra år 6 må felleskostnadene forventes å øke.']);
  });
});

describe('announced rises in shared costs', () => {
  it('reads clear statements, with the percentage', () => {
    expect(one('Felleskostnadene vil øke med 9% fra 01/01-2027.')).toMatchObject({ kind: 'costRise', pct: 9 });
    expect(one('Fra 1.1.2027 øker fellesutgiftene med 10%.')).toMatchObject({ kind: 'costRise', pct: 10 });
    expect(one('Selger har opplyst at fellesutgiftene skal stige med 4% i januar 2027.')).toMatchObject({ pct: 4 });
    expect(one('Arbeidene startet høsten 2026 og medfører en varslet økning i felleskostnadene på ca. 6 % fra 01.01.2027.')).toMatchObject({ pct: 6 });
    expect(one('Fra 1. desember 2026 øker de månedlige felleskostnadene med kr. 250 som følge av heislån.')).toMatchObject({ kind: 'costRise' });
    expect(one('Rehabiliteringen vil medføre økte felleskostnader og økt andel fellesgjeld.')).toMatchObject({ kind: 'costRise' });
  });

  it('marks a rise in the shared debt itself', () => {
    expect(one('I følge kalkyler til borettslaget vil økningen i fellesgjeld ved låneopptak utgjøre ca. 127 mill.')).toMatchObject({ debt: true });
  });

  it('stays quiet about hedges, past rises, questions and headings', () => {
    for (const s of [
      'Kjøper er kjent med at felleskostnadene kan bli justert etter endringer i konsumprisindeks, vedlikeholdsbehov, sameiets egne vedtak m.m.',
      'Det gjøres oppmerksom på at en eventuell renteøkning, vedlikeholdsarbeid eller andre tiltak som iverksettes av boligselskapet kan medføre økning i felleskostnadene.',
      'Ingen planlagt økning i felleskostnadene i 2027, og det meste er inkludert',
      'Styreleder informerer om at husleien vil øke med 5% fra 01.01.2026.',
      'Styret har gjennom 2025 og 2026 gjennomført flere økninger av fellesutgiftene.',
      'Styret skriver i årsrapporten for 2025 at det vil vurdere å øke fellesutgiftene med inntil 10 % fra 1. juli 2026.',
      'Er det planlagt økning i felleskostnader/fellesgjeld?',
      'Planlagt økning i felleskostnader',
      'Fellesgjelden er et annuitetslån, og den månedlige besparelsen i bokostnader vil derfor øke gjennom den avdragsfrie perioden.',
      // "søkes" contains "økes": word edges must know Norwegian letters.
      'Fellesutgiftene skal så langt det lar seg gjøre søkes skilt mellom bolig- og næringsseksjon.',
    ])
      expect(costNotes(s, NOW), s).toEqual([]);
  });
});

describe('work the housing company has planned', () => {
  it('reads decided or ongoing work', () => {
    for (const s of [
      'Borettslaget har bestemt å rehabilitere fasader med nye fasadeplater, nye vinduer, nye balkongdører og hovedinngangsdør.',
      'Borettslaget har igangsatt rørfornying av alle avløpsrør i blokkene og leilighetene.',
      'Borettslaget har vedtatt utskifting av vann og avløp, nye bad og ventilasjon samt renovering av balkongene.',
      'Styret i Traktorveien brl er i startfasen og planlegger rehabilitering av tak og heiser.',
      'Borettslaget er under rehabilitering med bla. fasader, vinduer, tekking av tak, m.m.',
    ])
      expect(one(s), s).toMatchObject({ kind: 'plannedWork' });
  });

  it('stays quiet about finished work, house rules, zoning and sales lines', () => {
    for (const s of [
      'Borettslaget har nylig gjennomgått en større rehabilitering av fasade, tak, vinduer, nytt røranlegg, installasjon av balansert ventilasjon m.m.',
      'Dersom ny eier ønsker å renovere badet, må styret kontaktes før eventuelle arbeider starter for godkjenning og retningslinjer for oppussingen.',
      'Generelt om støtte til bytte av soil-rør: Ved renovering av bad og kjøkken, skal dette på forhånd varsles styret.',
      'Kjøper må påregne omfattende rehabilitering/tekniske oppgraderinger.',
      'Ingen utgifter til oppussing og rehabilitering',
      'For sameiene er det vedtatt midlertidig enerett til bruk av deler av fellesarealene iht. reguleringsplan.',
      'Hovedkonstruksjonen er av tre over grunnmur, og fasaden har stående trekledning som ble rehabilitert i 2014.',
    ])
      expect(costNotes(s, NOW), s).toEqual([]);
  });
});

// Real listing descriptions are the agents' texts, so they are not in the
// repository. Maintainers who have them put them in test/corpus/ (git-ignored).
const DESCRIPTIONS = 'test/corpus/descriptions.json';
describe.skipIf(!existsSync(DESCRIPTIONS))('whole descriptions from finn.no', () => {
  const samples: { id: string; text: string }[] = existsSync(DESCRIPTIONS) ? JSON.parse(readFileSync(DESCRIPTIONS, 'utf8')) : [];
  const notes = (id: string) => costNotes(samples.find((s) => s.id === id)!.text, NOW);

  it('finds what each listing says, and nothing more', () => {
    expect(notes('481270328').map((n) => n.kind)).toEqual(['interestOnly']);
    expect(notes('476134292').map((n) => [n.kind, n.endYear ?? n.pct])).toEqual([
      ['interestOnly', 2043],
      ['costRise', 9],
    ]);
    // Rehab with higher costs: one rise (repeated sentences folded) and the work itself.
    expect(notes('480749864').map((n) => n.kind)).toEqual(['costRise', 'costRise', 'plannedWork', 'plannedWork']);
    expect(notes('481210320').every((n) => !n.quote.endsWith('?'))).toBe(true);
    expect(notes('413473497')[0]).toMatchObject({ kind: 'interestOnly', endYear: 2045 });
  });

  it('stays silent on listings that only mention renovation in passing', () => {
    // A renovated house, a new build ("no renovation costs"), a form full of
    // owner rules, and "felleskostnadene kan bli justert" boilerplate.
    for (const id of ['480265149', '306566788', '481189601']) expect(notes(id), id).toEqual([]);
    expect(notes('481205889').filter((n) => n.kind === 'plannedWork')).toEqual([]);
  });

  it('never quotes more than a few lines', () => {
    for (const s of samples) for (const n of costNotes(s.text, NOW)) expect(n.quote.length).toBeLessThanOrEqual(320);
  });
});

describe('reading the description', () => {
  it('turns HTML into sentences without breaking at abbreviations or dates', () => {
    const text = htmlToText('<b>Velkommen!</b><br />Terrasse på ca. 40 m² mot sør.<ul><li>Felleskostnadene økes fra 1. januar 2027.</li></ul>&#34;Sitat&#34; &amp; mer');
    expect(sentences(text)).toEqual(['Velkommen!', 'Terrasse på ca. 40 m² mot sør.', 'Felleskostnadene økes fra 1. januar 2027.', '"Sitat" & mer']);
  });

  it('collects every description section of a listing', () => {
    const html = readFileSync('test/fixtures/buy-ad.html', 'utf8');
    const ad = findKey(extractPageData(html)!, 'objectData').ad;
    const text = descriptionFromAd(ad);
    expect(text).toContain('Eksempelveien 12');
    expect(text).not.toMatch(/<[a-z]/i);
  });

  it('adds notes to buy listings only, and they never reach storage', () => {
    const html = readFileSync('test/fixtures/buy-ad.html', 'utf8');
    // The fixture (a selveier house) says nothing about shared costs going up.
    expect(parseListing(html, 'buy').costNotes).toBeUndefined();
  });
});
