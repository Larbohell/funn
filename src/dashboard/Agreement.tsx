import { ArrowLeft, ArrowRight, Check, Download, Link2, PenLine, Search } from 'lucide-preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pick } from '../lib/explain';
import { fetchListingPage } from '../lib/finn/fetch';
import type { ListingRegister } from '../lib/finn/parse-listing';
import { canonicalListingUrl, finnkodeFromUrl, kindFromUrl, listingUrl } from '../lib/finn/url';
import { amount, kr, parseInput, placeLine } from '../lib/format';
import { getLocale } from '../lib/i18n';
import { finnImage } from '../lib/sanitize';
import { getAgreement, getSettings, saveAgreement, saveSettings, subscribe } from '../lib/store';
import type { OffersState, Settings, TrackedListing } from '../lib/types';
import { homeFromListing, isCompany, terms, type Terms } from '../lib/agreement/model';
import { agreementDoc, countBlanks, type AgreementDoc, type Block, type Lang, type Part, type Run } from '../lib/agreement/text';
import { agreementPdf, downloadPdf, keepTogether } from '../lib/agreement/pdf';
import type { AgreementDraft, AgreementHome, FamilyHelp, Tenure } from '../lib/agreement/types';
import { coverImage } from '../ui/actions';
import { NumberInput } from '../ui/NumberInput';
import { useOffers } from '../ui/state';
import { meLabel, partnerLabel } from '../ui/names';
import { countWord } from '../lib/i18n';

type Step = 'intro' | 'home' | 'people' | 'purchase' | 'register' | 'equity' | 'loan' | 'shares' | 'costs' | 'breakup' | 'review';
const STEPS: Step[] = ['intro', 'home', 'people', 'purchase', 'register', 'equity', 'loan', 'shares', 'costs', 'breakup', 'review'];
/** The questions between the introduction and the review. */
const QUESTIONS = STEPS.length - 2;

/** Which part of the document each question fills in, for the preview beside it. */
const PART_OF: Partial<Record<Step, Part[]>> = {
  people: ['people'],
  purchase: ['home'],
  register: ['home'],
  equity: ['equity'],
  loan: ['loan'],
  shares: ['shares'],
  costs: ['costs'],
  breakup: ['breakup'],
};
const STEP_OF: Record<Part, Step> = {
  people: 'people',
  home: 'purchase',
  register: 'register',
  equity: 'equity',
  loan: 'loan',
  shares: 'shares',
  costs: 'costs',
  breakup: 'breakup',
};

const useAgreement = () => {
  const [d, set] = useState<AgreementDraft>();
  useEffect(() => {
    getAgreement().then(set);
    return subscribe((c) => c.agreement && set(c.agreement));
  }, []);
  return d;
};

/**
 * The samboeravtale: a few warm questions about what Funn doesn't know yet,
 * one at a time, with the agreement filling in beside them, and a PDF made
 * on this computer at the end. Everything Funn already knows (names, equity,
 * shares, the split, the loan offer, the home) is filled in to begin with.
 */
export function Agreement({ book, settings, homeId }: { book: Map<string, TrackedListing>; settings: Settings; homeId?: string }) {
  const draft = useAgreement();
  const offers = useOffers();
  const [step, setStep] = useState<Step>('intro');
  const top = useRef<HTMLDivElement>(null);

  // A link from a home ("we bought this one") picks it straight away.
  useEffect(() => {
    if (!draft || !homeId) return;
    const l = book.get(homeId);
    if (l && draft.home?.id !== homeId) saveAgreement({ home: homeFromListing(l), price: undefined, salesCosts: undefined, sharedDebt: undefined, loan: undefined });
  }, [draft === undefined, homeId]);

  if (!draft || !offers) return <section class="bb-deal" />;
  const t = terms(draft, settings, offers);
  const lang: Lang = draft.lang ?? (getLocale() === 'nb' ? 'nb' : 'en');
  const doc = agreementDoc(t, lang);
  const set = (p: Partial<AgreementDraft>) => saveAgreement(p);
  const i = STEPS.indexOf(step);
  const go = (s: Step) => {
    setStep(s);
    // Back to the question when it starts above the window.
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: 'start' });
  };
  const A = t.a || meLabel();
  const B = t.b || partnerLabel();
  const canGo = step !== 'home' || !!draft.home;
  const namesMissing = step === 'people' && (!t.a || !t.b);

  return (
    <section class={`bb-deal${step === 'review' ? ' bb-deal--review' : ''}`} ref={top}>
      <div class="bb-deal-main">
        {step !== 'intro' && step !== 'review' && (
          <div class="bb-guide-top">
            <span class="bb-guide-title">{pick(['Samboeravtale', 'Cohabitation agreement'])}</span>
            <span class="bb-guide-count bb-num">{pick([`${i} av ${QUESTIONS}`, `${i} of ${QUESTIONS}`])}</span>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canGo && !namesMissing) go(STEPS[i + 1]);
          }}
        >
          {step === 'intro' && <Intro />}
          {step === 'home' && <HomeStep book={book} draft={draft} set={set} names={[t.a, t.b]} />}
          {step === 'people' && <People t={t} draft={draft} set={set} />}
          {step === 'purchase' && <Purchase t={t} set={set} />}
          {step === 'register' && <Register t={t} set={set} />}
          {step === 'equity' && <Equity t={t} A={A} B={B} set={set} />}
          {step === 'loan' && <Loan t={t} A={A} B={B} set={set} />}
          {step === 'shares' && <Shares t={t} A={A} B={B} set={set} />}
          {step === 'costs' && <Costs t={t} A={A} B={B} draft={draft} set={set} />}
          {step === 'breakup' && <Breakup t={t} A={A} B={B} set={set} />}
          {step === 'review' && <Review doc={doc} lang={lang} set={set} onEdit={(p) => go(STEP_OF[p])} back={() => go('breakup')} />}
          {step !== 'review' && (
            <div class="bb-guide-nav">
              {i > 0 && (
                <button type="button" class="bb-btn bb-btn--quiet" onClick={() => go(STEPS[i - 1])}>
                  <ArrowLeft aria-hidden="true" />
                  {pick(['Tilbake', 'Back'])}
                </button>
              )}
              <button type="submit" class="bb-btn bb-btn--primary" disabled={!canGo || namesMissing}>
                {step === 'intro' ? pick(['Sett i gang', 'Get started']) : step === 'breakup' ? pick(['Se avtalen', 'See the agreement']) : pick(['Neste', 'Next'])}
                <ArrowRight aria-hidden="true" />
              </button>
            </div>
          )}
        </form>
      </div>
      {step !== 'intro' && step !== 'review' && (
        <aside class="bb-deal-side" aria-label={pick(['Avtalen så langt', 'The agreement so far'])}>
          <Paper doc={doc} current={PART_OF[step]} />
        </aside>
      )}
    </section>
  );
}

// ---------- steps ----------

function Intro() {
  return (
    <div class="bb-guide-step">
      <h2 id="bb-guide-q" class="bb-serif">
        {pick(['En samboeravtale for boligen dere kjøpte', 'A cohabitation agreement for the home you bought'])}
      </h2>
      <p class="bb-explain">
        {pick([
          'Vi lager et utkast ut fra det dere allerede har fortalt Funn, og spør bare om det som mangler. Avtalen handler om boligen: hvem som eier hva, hva hver av dere har betalt, og hva som skjer hvis dere selger, går fra hverandre eller en av dere dør.',
          'We make a draft from what you have already told Funn, and only ask for what is missing. The agreement is about the home: who owns what, what each of you has paid, and what happens if you sell, separate or one of you dies.',
        ])}
      </p>
      <p class="bb-explain">
        {pick([
          'Alt blir på denne datamaskinen, også PDF-en. Funn gir ikke juridisk rådgivning, så les utkastet nøye før dere signerer.',
          'Everything stays on this computer, the PDF too. Funn does not give legal advice, so read the draft carefully before you sign.',
        ])}
      </p>
    </div>
  );
}

function HomeStep({ book, draft, set, names }: { book: Map<string, TrackedListing>; draft: AgreementDraft; set: (p: Partial<AgreementDraft>) => void; names: [string, string] }) {
  const [q, setQ] = useState('');
  const [other, setOther] = useState<'link' | 'manual' | undefined>(draft.home && draft.home.source !== 'saved' ? draft.home.source : undefined);
  const homes = useMemo(
    () =>
      [...book.values()]
        .filter((l) => l.kind === 'buy')
        .sort((a, b) => Number(!!a.rejected) - Number(!!b.rejected) || Number(b.tags.length > 0) - Number(a.tags.length > 0) || b.updatedAt - a.updatedAt),
    [book],
  );
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? homes.filter((l) => [l.facts.address, l.facts.title, l.facts.city, l.facts.localArea, l.facts.postalCode, l.id].some((v) => v?.toLowerCase().includes(needle)))
    : homes;
  // A different home starts the numbers and register details afresh from that
  // home, so nothing typed for another one is left in the agreement. Picking
  // the same home again, or typing its address, keeps what was answered.
  const choose = (home: AgreementHome, register?: ListingRegister) => {
    const prev = draft.home;
    const other = !prev || prev.source !== home.source || (prev.id ?? '') !== (home.id ?? '');
    const fresh = other ? { price: undefined, salesCosts: undefined, sharedDebt: undefined, loan: undefined, gnr: '', bnr: '', snr: '', kommune: '', company: '', shareNo: '', orgNo: '' } : {};
    // What the listing page says fills only what isn't answered already.
    const filled = Object.fromEntries(Object.entries(register ?? {}).filter(([k, v]) => v && (other || !draft[k as keyof ListingRegister])));
    set({ home, ...fresh, ...filled });
  };

  return (
    <div class="bb-guide-step">
      <h2 id="bb-guide-q" class="bb-serif">
        {pick(['Hvilken bolig kjøpte dere?', 'Which home did you buy?'])}
      </h2>
      {homes.length > 0 && (
        <>
          {homes.length > 6 && (
            <label class="bb-deal-search">
              <Search aria-hidden="true" />
              <input class="bb-line-input" type="search" value={q} placeholder={pick(['Søk etter adresse eller sted', 'Search by address or area'])} aria-label={pick(['Søk blant boligene dine', 'Search your homes'])} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <ul class="bb-deal-homes" role="radiogroup" aria-label={pick(['Boligene dine', 'Your homes'])}>
            {shown.map((l) => {
              const on = draft.home?.source === 'saved' && draft.home.id === l.id;
              const img = finnImage(coverImage(l), 240);
              return (
                <li key={l.id}>
                  <button type="button" role="radio" aria-checked={on} class="bb-deal-home" onClick={() => choose(homeFromListing(l))}>
                    {img ? <img src={img} alt="" width={64} height={46} loading="lazy" decoding="async" /> : <span class="bb-deal-noimg" />}
                    <span class="bb-deal-home-text">
                      <strong>{l.facts.address || l.facts.title || l.id}</strong>
                      <small>{placeLine(l.facts.localArea, l.facts.city, l.facts.askingPrice ? kr(l.facts.askingPrice) : undefined)}</small>
                    </span>
                    {on && <Check class="bb-deal-check" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li class="bb-muted bb-deal-none">{pick(['Ingen av boligene dine passer søket.', 'None of your homes match.'])}</li>}
          </ul>
        </>
      )}
      <p class="bb-deal-other">
        {homes.length > 0 ? pick(['Står den ikke her?', 'Not in the list?']) : pick(['Den er ikke lagret i Funn ennå.', 'It isn’t saved in Funn yet.'])}{' '}
        <button type="button" class="bb-link" aria-expanded={other === 'link'} onClick={() => setOther(other === 'link' ? undefined : 'link')}>
          <Link2 aria-hidden="true" />
          {pick(['Lim inn lenken fra Finn', 'Paste the Finn link'])}
        </button>{' '}
        <button type="button" class="bb-link" aria-expanded={other === 'manual'} onClick={() => setOther(other === 'manual' ? undefined : 'manual')}>
          <PenLine aria-hidden="true" />
          {pick(['Skriv inn selv', 'Type it in'])}
        </button>
      </p>
      {other === 'link' && <FromLink current={draft.home} choose={choose} />}
      {other === 'manual' && <Manual home={draft.home?.source === 'manual' ? draft.home : undefined} choose={choose} />}
      <p class="bb-deal-congrats" aria-live="polite">
        {draft.home?.address ? <Congrats address={draft.home.address} names={names} /> : null}
      </p>
    </div>
  );
}

/** Once they have said which home they bought: they did it, so say so. */
function Congrats({ address, names }: { address: string; names: [string, string] }) {
  // First names: this is a warm word, not the contract.
  const [a, b] = names.map((n) => n.trim().split(/\s+/)[0] ?? '');
  const both = a && b;
  return (
    <>
      {pick([
        both ? `Gratulerer med ${address}, ${a} og ${b}!` : `Gratulerer med ${address}!`,
        both ? `Congratulations on ${address}, ${a} and ${b}!` : `Congratulations on ${address}!`,
      ])}{' '}
      <span>{pick(['Håper dere får det godt der.', 'We hope you’ll be happy there.'])}</span>
    </>
  );
}

/** Reads the one listing page the couple pasted, only when they ask. */
function FromLink({ current, choose }: { current?: AgreementHome; choose: (h: AgreementHome, r?: ListingRegister) => void }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'bad' | 'failed'>('idle');
  const fetchIt = async () => {
    const raw = url.trim();
    const id = /^\d{6,12}$/.test(raw) ? raw : finnkodeFromUrl(raw);
    if (!id || (!/^\d+$/.test(raw) && !/^https:\/\/(www\.)?finn\.no\//i.test(raw))) return setState('bad');
    setState('busy');
    const href = (!/^\d+$/.test(raw) && canonicalListingUrl(raw.replace('://finn.no', '://www.finn.no'), id)) || listingUrl(id);
    const page = await fetchListingPage(href, id, kindFromUrl(href) ?? 'buy', { dom: false });
    if (!page || !page.facts.address) return setState('failed');
    setState('idle');
    const now = Date.now();
    choose(homeFromListing({ id, kind: 'buy', url: href, facts: page.facts, note: '', tags: [], overrides: {}, addedAt: now, updatedAt: now, changes: [] }, 'link'), page.register);
  };
  return (
    <div class="bb-deal-sub">
      <div class="bb-guide-fields">
        <label class="bb-field bb-field--wide bb-deal-url">
          <span>{pick(['Lenken til annonsen, eller finnkoden', 'The listing’s link, or its Finn code'])}</span>
          <input class="bb-line-input" value={url} placeholder="https://www.finn.no/…" onInput={(e) => setUrl((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), fetchIt())} />
        </label>
        <button type="button" class="bb-btn bb-btn--outline" disabled={state === 'busy' || !url.trim()} onClick={fetchIt}>
          {state === 'busy' ? pick(['Henter …', 'Fetching …']) : pick(['Hent boligen', 'Get the home'])}
        </button>
      </div>
      {state === 'bad' && <p class="bb-deal-warn">{pick(['Det ser ikke ut som en lenke til en annonse på finn.no.', 'That doesn’t look like a link to a finn.no listing.'])}</p>}
      {state === 'failed' && (
        <p class="bb-deal-warn">
          {pick(['Fant ikke annonsen. Er den tatt ned, kan dere skrive inn boligen selv.', 'Couldn’t find the listing. If it has been taken down, type the home in yourselves.'])}
        </p>
      )}
      {current?.source === 'link' && (
        <p class="bb-deal-picked">
          <Check aria-hidden="true" />
          {placeLine(current.address, current.city)}
        </p>
      )}
    </div>
  );
}

function Manual({ home, choose }: { home?: AgreementHome; choose: (h: AgreementHome) => void }) {
  const [h, setH] = useState<AgreementHome>(home ?? { source: 'manual', address: '', postalCode: '', city: '', tenure: 'selveier' });
  const update = (p: Partial<AgreementHome>) => {
    const next = { ...h, ...p };
    setH(next);
    if (next.address.trim()) choose(next);
  };
  return (
    <div class="bb-deal-sub">
      <div class="bb-guide-fields">
        <Text label={pick(['Adresse', 'Address'])} value={h.address} set={(v) => update({ address: v })} wide max={120} />
        <Text label={pick(['Postnummer', 'Postcode'])} value={h.postalCode} set={(v) => update({ postalCode: v })} max={10} />
        <Text label={pick(['Sted', 'Town'])} value={h.city} set={(v) => update({ city: v })} max={60} />
      </div>
      <TenureChoice value={h.tenure} set={(tenure) => update({ tenure })} />
    </div>
  );
}

function TenureChoice({ value, set }: { value: Tenure; set: (t: Tenure) => void }) {
  return (
    <fieldset class="bb-choice bb-choice--inline bb-deal-tenure">
      <legend>{pick(['Hvordan eier dere den?', 'How do you own it?'])}</legend>
      {(['selveier', 'andel', 'aksje'] as const).map((v) => (
        <label key={v}>
          <input type="radio" name="bb-deal-tenure" checked={value === v} onChange={() => set(v)} />
          {v === 'selveier' ? pick(['Selveier', 'Freehold']) : v === 'andel' ? pick(['Borettslag', 'Housing co-op']) : pick(['Aksjeleilighet', 'Housing company'])}
        </label>
      ))}
    </fieldset>
  );
}

function People({ t, draft, set }: { t: Terms; draft: AgreementDraft; set: (p: Partial<AgreementDraft>) => void }) {
  const saveName = async (who: 'a' | 'b', v: string) => {
    const s = await getSettings();
    if (who === 'a') await saveSettings({ myName: v.trim() });
    else await saveSettings({ partner: { ...s.partner, name: v.trim() } });
  };
  return (
    <Q
      q={pick(['Hvem er dere?', 'Who are you?'])}
      note={pick(['Med fullt navn og fødselsdato er det ingen tvil om hvem avtalen gjelder.', 'With full names and dates of birth, there is no doubt who the agreement is between.'])}
    >
      <div class="bb-deal-people">
        <Text label={pick(['Fullt navn', 'Full name'])} value={t.a} set={(v) => saveName('a', v)} wide max={40} />
        <Text label={pick(['Født', 'Born'])} value={draft.bornA} set={(v) => set({ bornA: v })} placeholder={pick(['dd.mm.åååå', 'dd.mm.yyyy'])} max={10} />
        <Text label={pick(['Fullt navn', 'Full name'])} value={t.b} set={(v) => saveName('b', v)} wide max={40} />
        <Text label={pick(['Født', 'Born'])} value={draft.bornB} set={(v) => set({ bornB: v })} placeholder={pick(['dd.mm.åååå', 'dd.mm.yyyy'])} max={10} />
      </div>
      <fieldset class="bb-choice bb-guide-choice bb-deal-q2">
        <legend>
          {pick(['Har dere barn sammen?', 'Do you have children together?'])}
          <small>{pick(['Det avgjør hva loven sier om arv hvis en av dere dør.', 'It decides what the law says about inheritance if one of you dies.'])}</small>
        </legend>
        {(['none', 'yes', 'expecting'] as const).map((v) => (
          <label key={v}>
            <input type="radio" name="bb-deal-kids" checked={draft.children === v} onChange={() => set({ children: v })} />
            {v === 'none' ? pick(['Nei', 'No']) : v === 'yes' ? pick(['Ja', 'Yes']) : pick(['Vi venter barn', 'We’re expecting'])}
          </label>
        ))}
      </fieldset>
    </Q>
  );
}

function Purchase({ t, set }: { t: Terms; set: (p: Partial<AgreementDraft>) => void }) {
  const company = isCompany(t.tenure);
  return (
    <Q
      q={pick([`Hva betalte dere for ${t.home?.address || 'boligen'}?`, `What did you pay for ${t.home?.address || 'the home'}?`])}
      note={pick([
        'Står i kjøpekontrakten og oppgjøret fra megleren. Vi har fylt inn det vi vet, så rett det som ikke stemmer.',
        'It’s in the purchase contract and the agent’s settlement. We have filled in what we know; correct anything that’s off.',
      ])}
    >
      <div class="bb-guide-fields">
        <Amount label={pick(['Kjøpesum, kr', 'Price, NOK'])} value={t.price} onSave={(n) => set({ price: n })} />
        <Amount label={pick(['Omkostninger, kr', 'Purchase costs, NOK'])} value={t.salesCosts} onSave={(n) => set({ salesCosts: n })} />
        {company && <Amount label={pick(['Andel av fellesgjeld, kr', 'Share of common debt, NOK'])} value={t.sharedDebt} onSave={(n) => set({ sharedDebt: n })} />}
        <label class="bb-field">
          <span>{pick(['Dere overtok', 'You took over'])}</span>
          <input class="bb-line-input" type="date" value={t.takeover} onChange={(e) => set({ takeover: (e.target as HTMLInputElement).value })} />
        </label>
      </div>
    </Q>
  );
}

function Register({ t, set }: { t: Terms; set: (p: Partial<AgreementDraft>) => void }) {
  const company = isCompany(t.tenure);
  return (
    <Q
      q={company ? pick(['Hvilken andel er det?', 'Which share is it?']) : pick(['Hvor står boligen i grunnboken?', 'Where is the home in the land register?'])}
      note={
        t.home?.source === 'link' && (company ? t.company || t.shareNo || t.orgNo : t.gnr || t.kommune)
          ? pick([
              'Vi har fylt inn det annonsen viste. Sjekk det mot kjøpekontrakten, og rett det som ikke stemmer.',
              'We filled in what the listing showed. Check it against the purchase contract, and correct anything that’s wrong.',
            ])
          : pick([
              'Står i kjøpekontrakten. Lar dere feltene stå tomme, blir det linjer dere fyller ut for hånd.',
              'It’s in the purchase contract. Leave the fields empty and they become lines to fill in by hand.',
            ])
      }
    >
      {company ? (
        <div class="bb-guide-fields">
          <Text label={t.tenure === 'andel' ? pick(['Borettslaget', 'The housing co-op']) : pick(['Selskapet', 'The company'])} value={t.company} set={(v) => set({ company: v })} wide max={100} />
          <Text label={t.tenure === 'andel' ? pick(['Andelsnummer', 'Share number']) : pick(['Aksjenummer', 'Share number'])} value={t.shareNo} set={(v) => set({ shareNo: v })} max={30} />
          <Text label={pick(['Organisasjonsnummer', 'Organisation number'])} value={t.orgNo} set={(v) => set({ orgNo: v })} max={20} />
        </div>
      ) : (
        <div class="bb-guide-fields">
          <Text label={pick(['Gårdsnummer (gnr.)', 'Land number (gnr.)'])} value={t.gnr} set={(v) => set({ gnr: v })} max={6} digits />
          <Text label={pick(['Bruksnummer (bnr.)', 'Title number (bnr.)'])} value={t.bnr} set={(v) => set({ bnr: v })} max={6} digits />
          <Text label={pick(['Seksjonsnummer (snr.)', 'Section number (snr.)'])} value={t.snr} set={(v) => set({ snr: v })} max={6} digits />
          <Text label={pick(['Kommune', 'Municipality'])} value={t.kommune} set={(v) => set({ kommune: v })} placeholder={t.home?.city || undefined} max={60} />
          <p class="bb-explain bb-deal-snr">
            {pick([
              'Seksjonsnummer har bare leiligheter i et sameie. Er det et hus, lar dere det feltet stå tomt.',
              'Only flats in a sameie have a section number. For a house, leave that field empty.',
            ])}
          </p>
        </div>
      )}
    </Q>
  );
}

function Equity({ t, A, B, set }: { t: Terms; A: string; B: string; set: (p: Partial<AgreementDraft>) => void }) {
  return (
    <Q
      q={pick(['Hvor mye egenkapital la hver av dere inn?', 'How much equity did each of you put in?'])}
      note={pick([
        'Det dere betalte selv til kjøpesummen og omkostningene, utenom lånet i banken. Gaver og lån fra familien regnes med.',
        'What you paid yourselves towards the price and the purchase costs, apart from the bank loan. Gifts and loans from family count.',
      ])}
    >
      <div class="bb-guide-fields">
        <Amount label={`${A}, kr`} value={t.equityA} onSave={(n) => set({ equityA: n ?? 0 })} />
        <Amount label={`${B}, kr`} value={t.equityB} onSave={(n) => set({ equityB: n ?? 0 })} />
      </div>
      <Help who={A} name="a" help={t.helpA} set={(helpA) => set({ helpA })} />
      <Help who={B} name="b" help={t.helpB} set={(helpB) => set({ helpB })} />
      <WhyHelp />
    </Q>
  );
}

/** Why the agreement asks about money from family, folded until asked. */
function WhyHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div class="bb-deal-why">
      <button type="button" class="bb-whatis bb-whatis--text" aria-expanded={open} aria-controls="bb-deal-why-help" onClick={() => setOpen(!open)}>
        {pick(['Hvorfor spør vi om dette?', 'Why do we ask?'])}
      </button>
      {open && (
        <p class="bb-explain" id="bb-deal-why-help" role="note">
          {pick([
            'Når familien hjelper til, er pengene som regel ment for den ene av dere. Står det i avtalen, er det ingen tvil om at de regnes som den personens egenkapital, også om dere selger eller går fra hverandre. Et lån fra familien må betales tilbake, og avtalen sier hvem av dere som skylder det.',
            'When family helps, the money is usually meant for one of you. With it in the agreement, there is no doubt it counts as that person’s equity, also if you sell or separate. A loan from family has to be paid back, and the agreement says which of you owes it.',
          ])}
        </p>
      )}
    </div>
  );
}

function Help({ who, name, help, set }: { who: string; name: string; help: FamilyHelp; set: (h: FamilyHelp) => void }) {
  return (
    <fieldset class="bb-choice bb-deal-help">
      <legend>{pick([`Fikk ${who} hjelp fra familien til det?`, `Did ${who} get help from family with it?`])}</legend>
      <div class="bb-choice--inline">
        {(['none', 'gift', 'loan'] as const).map((v) => (
          <label key={v}>
            <input type="radio" name={`bb-deal-help-${name}`} checked={help.kind === v} onChange={() => set({ ...help, kind: v })} />
            {v === 'none' ? pick(['Nei', 'No']) : v === 'gift' ? pick(['Ja, en gave', 'Yes, a gift']) : pick(['Ja, et lån', 'Yes, a loan'])}
          </label>
        ))}
      </div>
      {help.kind !== 'none' && (
        <div class="bb-guide-fields">
          <Amount label={help.kind === 'gift' ? pick(['Gaven, kr', 'The gift, NOK']) : pick(['Lånet, kr', 'The loan, NOK'])} value={help.amount} onSave={(amount) => set({ ...help, amount })} />
          <Text label={help.kind === 'gift' ? pick(['Fra hvem', 'From whom']) : pick(['Lånt av', 'Lent by'])} value={help.from} set={(from) => set({ ...help, from })} placeholder={pick(['mamma og pappa', 'Mum and Dad'])} wide max={60} />
        </div>
      )}
    </fieldset>
  );
}

function Loan({ t, A, B, set }: { t: Terms; A: string; B: string; set: (p: Partial<AgreementDraft>) => void }) {
  return (
    <Q
      q={pick(['Hva lånte dere i banken?', 'What did you borrow from the bank?'])}
      note={pick(['Lånebeløpet står i lånedokumentene. Vi har regnet ut et forslag fra kjøpesummen og egenkapitalen.', 'The amount is in the loan documents. We have worked out a suggestion from the price and your equity.'])}
    >
      <div class="bb-guide-fields">
        <Amount label={pick(['Lånet, kr', 'The loan, NOK'])} value={t.loan} onSave={(n) => set({ loan: n })} />
        <Text label={pick(['Bank', 'Bank'])} value={t.bank} set={(v) => set({ bank: v })} wide max={60} />
      </div>
      <fieldset class="bb-choice bb-guide-choice bb-deal-q2">
        <legend>{pick(['Hvem står lånet på?', 'Whose name is the loan in?'])}</legend>
        {(['both', 'a', 'b'] as const).map((v) => (
          <label key={v}>
            <input type="radio" name="bb-deal-holder" checked={t.loanHolder === v} onChange={() => set({ loanHolder: v })} />
            {v === 'both' ? pick(['Begge', 'Both of us']) : v === 'a' ? pick([`Bare ${A}`, `Only ${A}`]) : pick([`Bare ${B}`, `Only ${B}`])}
          </label>
        ))}
      </fieldset>
    </Q>
  );
}

function Shares({ t, A, B, set }: { t: Terms; A: string; B: string; set: (p: Partial<AgreementDraft>) => void }) {
  const more = t.equityShareA != null && t.equityShareA > t.shareA ? A : B;
  return (
    <Q
      q={pick(['Hvor mye eier hver av dere?', 'How much does each of you own?'])}
      note={
        t.equityShareA != null
          ? pick([
              `${A} la inn ${t.equityShareA}\u00a0% av egenkapitalen, og ${B} ${100 - t.equityShareA}\u00a0%. Det vanlige er å eie i samme forhold, men dere kan velge noe annet.`,
              `${A} put in ${t.equityShareA}% of the equity, and ${B} ${100 - t.equityShareA}%. Owning in the same proportion is usual, but you can choose otherwise.`,
            ])
          : pick(['Det vanlige er å eie i samme forhold som dere la inn egenkapital.', 'It’s usual to own in the same proportion as the equity you put in.'])
      }
    >
      <div class="bb-split-own bb-guide-own">
        <label for="bb-deal-own">{pick(['Hvem eier hvor mye', 'Who owns how much'])}</label>
        <input id="bb-deal-own" type="range" min={1} max={99} step={1} value={t.shareA} aria-valuetext={`${A} ${t.shareA} %, ${B} ${100 - t.shareA} %`} onInput={(e) => set({ ownershipPct: Number((e.target as HTMLInputElement).value) })} />
        <span class="bb-num">
          {A} {t.shareA} % · {B} {100 - t.shareA} %
        </span>
        {t.equityShareA != null && t.equityShareA !== t.shareA && (
          <button type="button" class="bb-link bb-small" onClick={() => set({ ownershipPct: t.equityShareA })}>
            {pick([`Eie etter egenkapitalen (${t.equityShareA} / ${100 - t.equityShareA})`, `Own by the equity (${t.equityShareA} / ${100 - t.equityShareA})`])}
          </button>
        )}
      </div>
      {t.mismatch && (
        <fieldset class="bb-choice bb-guide-choice bb-deal-q2">
          <legend>
            {pick([`${more} la inn mer enn eierandelen tilsier. Hvis dere selger eller går fra hverandre:`, `${more} put in more than the ownership share reflects. If you sell or separate:`])}
          </legend>
          <label>
            <input type="radio" name="bb-deal-first" checked={t.equityFirst} onChange={() => set({ equityFirst: true })} />
            {pick(['Hver får egenkapitalen sin tilbake først, og resten deles', 'Each gets their equity back first, and the rest is shared'])}
          </label>
          <label>
            <input type="radio" name="bb-deal-first" checked={!t.equityFirst} onChange={() => set({ equityFirst: false })} />
            {pick(['Alt deles etter eierandelene', 'Everything is shared by the ownership shares'])}
          </label>
        </fieldset>
      )}
      {t.equityFirst && (
        <fieldset class="bb-choice bb-guide-choice bb-deal-q2">
          <legend>
            {pick(['Skal egenkapitalen følge prisstigningen?', 'Should the equity keep up with inflation?'])}
            <small>
              {pick([
                'Gjør den det, får hver av dere tilbake omtrent like mye verdt som da dere kjøpte, regnet etter konsumprisindeksen. Ellers får dere tilbake det samme kronebeløpet.',
                'If it does, each of you gets back about the same value as when you bought, by the consumer price index. Otherwise you get back the same amount in kroner.',
              ])}
            </small>
          </legend>
          <label>
            <input type="radio" name="bb-deal-kpi" checked={!t.inflation} onChange={() => set({ inflation: false })} />
            {pick(['Nei, det samme kronebeløpet', 'No, the same amount in kroner'])}
          </label>
          <label>
            <input type="radio" name="bb-deal-kpi" checked={t.inflation} onChange={() => set({ inflation: true })} />
            {pick(['Ja, justert etter prisstigningen', 'Yes, adjusted for inflation'])}
          </label>
        </fieldset>
      )}
    </Q>
  );
}

function Costs({ t, A, B, draft, set }: { t: Terms; A: string; B: string; draft: AgreementDraft; set: (p: Partial<AgreementDraft>) => void }) {
  const mode = draft.payMode ?? (t.payA === t.shareA ? 'own' : t.payA === 50 ? 'equal' : 'other');
  const choose = (m: typeof mode) => set({ payMode: m, ...(m === 'other' ? { payPct: t.payA } : {}) });
  return (
    <Q
      q={pick(['Hvordan deler dere de faste utgiftene?', 'How do you share the regular costs?'])}
      note={pick(['Renter og avdrag, felleskostnader, avgifter og forsikring. Fordelingen endrer ikke hvem som eier hva.', 'Interest and repayments, common costs, charges and insurance. The split doesn’t change who owns what.'])}
    >
      <fieldset class="bb-choice bb-guide-choice">
        <legend class="bb-sr">{pick(['Slik deles utgiftene', 'How the costs are shared'])}</legend>
        <label>
          <input type="radio" name="bb-deal-pay" checked={mode === 'own'} onChange={() => choose('own')} />
          {pick([`Etter eierandelene (${t.shareA} / ${100 - t.shareA})`, `By ownership (${t.shareA} / ${100 - t.shareA})`])}
        </label>
        <label>
          <input type="radio" name="bb-deal-pay" checked={mode === 'equal'} onChange={() => choose('equal')} />
          {pick(['Likt', 'Equally'])}
        </label>
        <label>
          <input type="radio" name="bb-deal-pay" checked={mode === 'other'} onChange={() => choose('other')} />
          {pick(['På en annen måte', 'Some other way'])}
        </label>
      </fieldset>
      {mode === 'other' && (
        <div class="bb-split-own bb-guide-own">
          <label for="bb-deal-pay-pct">{pick(['Hvem betaler hvor mye', 'Who pays how much'])}</label>
          <input id="bb-deal-pay-pct" type="range" min={0} max={100} step={1} value={t.payA} aria-valuetext={`${A} ${t.payA} %, ${B} ${100 - t.payA} %`} onInput={(e) => set({ payMode: 'other', payPct: Number((e.target as HTMLInputElement).value) })} />
          <span class="bb-num">
            {A} {t.payA} % · {B} {100 - t.payA} %
          </span>
        </div>
      )}
    </Q>
  );
}

function Breakup({ t, A, B, set }: { t: Terms; A: string; B: string; set: (p: Partial<AgreementDraft>) => void }) {
  return (
    <Q
      q={pick(['Hvis dere går fra hverandre og begge vil bo der, hvem får overta?', 'If you separate and both want to stay, who takes over?'])}
      note={pick([
        'Den som overtar, betaler den andre ut etter markedsverdien. Ingen av dere håper å trenge dette, men det er lettere å bli enige nå.',
        'Whoever takes over buys the other out at market value. Neither of you hopes to need this, but it is easier to agree now.',
      ])}
    >
      <fieldset class="bb-choice bb-guide-choice">
        <legend class="bb-sr">{pick(['Hvem får overta', 'Who takes over'])}</legend>
        {(['lots', 'a', 'b'] as const).map((v) => (
          <label key={v}>
            <input type="radio" name="bb-deal-stays" checked={t.stays === v} onChange={() => set({ stays: v })} />
            {v === 'lots' ? pick(['Vi trekker lodd', 'We draw lots']) : v === 'a' ? pick([`${A} får velge først`, `${A} gets first choice`]) : pick([`${B} får velge først`, `${B} gets first choice`])}
          </label>
        ))}
      </fieldset>
      <Deadline months={t.months} set={(months) => set({ months })} />
    </Q>
  );
}

/** The usual three months, said plainly; another length only if they ask for it. */
function Deadline({ months, set }: { months: number; set: (m: number) => void }) {
  const [open, setOpen] = useState(months !== DEFAULT_MONTHS);
  const len = (m: number) => pick([`${countWord(m)} måneder`, `${countWord(m)} months`]);
  return (
    <div class="bb-deal-q2 bb-deal-deadline">
      <p>
        {pick([
          `Den som overtar, får ${len(months)} til å ordne lånet og betale den andre.${months === DEFAULT_MONTHS ? ' Det er vanlig, og gir tid til verdivurdering og banken.' : ''} Betales det for sent, kommer det rente på, og den andre kan kreve boligen solgt.`,
          `Whoever takes over gets ${len(months)} to sort out the loan and pay the other.${months === DEFAULT_MONTHS ? ' That is usual, and leaves time for the valuation and the bank.' : ''} If the payment is late, interest is added, and the other can ask for the home to be sold.`,
        ])}
      </p>
      {!open ? (
        <button type="button" class="bb-link bb-small" onClick={() => setOpen(true)}>
          {pick(['Vil dere ha en annen frist?', 'Want a different deadline?'])}
        </button>
      ) : (
        <fieldset class="bb-choice bb-choice--inline">
          <legend>{pick(['Fristen', 'The deadline'])}</legend>
          {[2, 3, 6].map((m) => (
            <label key={m}>
              <input type="radio" name="bb-deal-months" checked={months === m} onChange={() => set(m)} />
              {len(m)}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

const DEFAULT_MONTHS = 3;

function Review({ doc, lang, set, onEdit, back }: { doc: AgreementDoc; lang: Lang; set: (p: Partial<AgreementDraft>) => void; onEdit: (p: Part) => void; back: () => void }) {
  const blanks = countBlanks(doc);
  const [saved, setSaved] = useState(false);
  return (
    <div class="bb-deal-review">
      <div class="bb-deal-bar">
        <button type="button" class="bb-btn bb-btn--quiet" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          {pick(['Tilbake', 'Back'])}
        </button>
        <div class="bb-views" role="group" aria-label={pick(['Språket i avtalen', 'Language of the agreement'])}>
          {(['nb', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => set({ lang: l })}>
              {l === 'nb' ? 'Norsk' : 'English'}
            </button>
          ))}
        </div>
        <button
          type="button"
          class="bb-btn bb-btn--primary"
          onClick={() => {
            downloadPdf(agreementPdf(doc), doc.filename);
            setSaved(true);
          }}
        >
          <Download aria-hidden="true" />
          {pick(['Last ned PDF', 'Download PDF'])}
        </button>
      </div>
      <p class="bb-explain">
        {pick([
          'Les avtalen sammen. Klikk på en del for å endre den.',
          'Read the agreement together. Click a part to change it.',
        ])}{' '}
        {blanks > 0 &&
          pick([
            `${blanks === 1 ? 'Én linje står' : `${cap(countWord(blanks))} linjer står`} tom${blanks === 1 ? '' : 'me'} og fylles ut for hånd.`,
            `${blanks === 1 ? 'One line is' : `${cap(countWord(blanks))} lines are`} left blank to fill in by hand.`,
          ])}
        {lang === 'en' && pick([' Den engelske versjonen er en oversettelse; norsk er tryggest hvis dere er usikre.', ' The English version is a translation; Norwegian is safest if in doubt.'])}
      </p>
      {saved && (
        <p class="bb-deal-saved" role="status">
          <Check aria-hidden="true" />
          {pick(['PDF-en er lagret på datamaskinen. Første side er en sjekkliste til dere og er ikke en del av avtalen.', 'The PDF is saved on your computer. The first page is a checklist for you and is not part of the agreement.'])}
        </p>
      )}
      <Paper doc={doc} onEdit={onEdit} full />
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the paper ----------

function RunsView({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) =>
        typeof r === 'string' ? (
          keepTogether(r)
        ) : 'b' in r ? (
          <strong key={i}>{r.b}</strong>
        ) : (
          <span key={i} class="bb-paper-blank" style={{ width: `${r.blank * 0.42}em` }}>
            <span class="bb-sr">{pick(['(fylles ut for hånd)', '(to fill in by hand)'])}</span>
          </span>
        ),
      )}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.t) {
    case 'title':
      return (
        <header class="bb-paper-title">
          <h3>{b.text}</h3>
          {b.sub && (
            <p>
              <RunsView runs={b.sub} />
            </p>
          )}
        </header>
      );
    case 'h':
      return <h4>{b.text.replace('  ', ' ')}</h4>;
    case 'p':
      return (
        <p class={b.quiet ? 'bb-paper-quiet' : undefined}>
          <RunsView runs={b.runs} />
        </p>
      );
    case 'list':
      return b.bullets ? (
        <ul>
          {b.items.map((it, i) => (
            <li key={i}>
              <RunsView runs={it} />
            </li>
          ))}
        </ul>
      ) : (
        <ol>
          {b.items.map((it, i) => (
            <li key={i}>
              <RunsView runs={it} />
            </li>
          ))}
        </ol>
      );
    case 'table':
      return (
        <table class="bb-paper-table">
          {b.head.length > 0 && (
            <thead>
              <tr>
                {b.head.map((h, i) => (
                  <th key={i} class={b.align?.[i] === 'r' ? 'bb-num-col' : undefined} style={{ width: `${b.widths[i] * 100}%` }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} class={b.align?.[c] === 'r' ? 'bb-num-col' : undefined} style={b.head.length ? undefined : { width: `${b.widths[c] * 100}%` }}>
                    <RunsView runs={cell} />
                  </td>
                ))}
              </tr>
            ))}
            {Array.from({ length: Math.min(b.empty ?? 0, 3) }, (_, r) => (
              <tr key={`e${r}`} class="bb-paper-empty">
                {b.widths.map((_, c) => (
                  <td key={c} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'sign':
      return (
        <div class="bb-paper-sign">
          <div class="bb-paper-sign-line">{pick(['Sted og dato', 'Place and date'])}</div>
          <div class="bb-paper-sign-row">
            {b.names.map((n, i) => (
              <div key={i} class="bb-paper-sign-line">
                {n}
              </div>
            ))}
          </div>
        </div>
      );
  }
}

/** The agreement drawn as paper. Beside the questions it marks the part the question fills in; in the review each part opens its question. */
function Paper({ doc, current, onEdit, full }: { doc: AgreementDoc; current?: Part[]; onEdit?: (p: Part) => void; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.is-current');
    const box = ref.current;
    if (el && box) box.scrollTo({ top: Math.max(0, el.offsetTop - 24), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [current?.join()]);
  const partOf = (b: Block) => ('part' in b ? b.part : undefined);
  const render = (list: Block[], key: string) =>
    list.map((b, i) => {
      const part = partOf(b);
      const on = !!part && !!current?.includes(part);
      const cls = `bb-paper-block${on ? ' is-current' : ''}${onEdit && part ? ' is-editable' : ''}`;
      return onEdit && part ? (
        <div key={`${key}${i}`} class={cls} onClick={() => onEdit(part)}>
          <BlockView b={b} />
        </div>
      ) : (
        <div key={`${key}${i}`} class={cls}>
          <BlockView b={b} />
        </div>
      );
    });
  return (
    <div class={`bb-paper${full ? ' bb-paper--full' : ''}`} ref={ref} lang={doc.lang === 'nb' ? 'nb' : 'en'}>
      <div class="bb-paper-sheet">{render(doc.body, 'b')}</div>
      {full && <div class="bb-paper-sheet">{render(doc.appendix, 'a')}</div>}
      {full && onEdit && <EditLinks onEdit={onEdit} />}
    </div>
  );
}

/** Keyboard route to every question, since the paper's parts are clicked with a mouse. */
function EditLinks({ onEdit }: { onEdit: (p: Part) => void }) {
  const items: [Part, string][] = [
    ['people', pick(['Navn, fødselsdato og barn', 'Names, birth dates and children'])],
    ['home', pick(['Kjøpesum og overtakelse', 'Price and takeover'])],
    ['register', pick(['Grunnboken eller andelen', 'Land register or share'])],
    ['equity', pick(['Egenkapital og hjelp fra familien', 'Equity and help from family'])],
    ['loan', pick(['Lånet', 'The loan'])],
    ['shares', pick(['Eierandeler', 'Ownership shares'])],
    ['costs', pick(['Utgiftene', 'The costs'])],
    ['breakup', pick(['Hvis dere går fra hverandre', 'If you separate'])],
  ];
  return (
    <nav class="bb-deal-edit" aria-label={pick(['Endre svarene', 'Change your answers'])}>
      <span>{pick(['Endre:', 'Change:'])}</span>
      {items.map(([p, label]) => (
        <button key={p} type="button" class="bb-link" onClick={() => onEdit(p)}>
          {label}
        </button>
      ))}
    </nav>
  );
}

// ---------- small parts ----------

function Q(props: { q: string; note: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>('input:checked, input:not([type=radio])')?.focus();
  }, []);
  return (
    <div class="bb-guide-step" ref={ref}>
      <h2 id="bb-guide-q" class="bb-serif">
        {props.q}
      </h2>
      <p class="bb-explain">{props.note}</p>
      {props.children}
    </div>
  );
}

function Text(props: { label: string; value: string; set: (v: string) => void; placeholder?: string; wide?: boolean; max?: number; digits?: boolean }) {
  const [v, setV] = useState(props.value);
  return (
    <label class={`bb-field${props.wide ? ' bb-field--wide' : ''}`}>
      <span>{props.label}</span>
      <input
        class="bb-line-input"
        value={v}
        placeholder={props.placeholder}
        maxLength={props.max ?? 80}
        inputMode={props.digits ? 'numeric' : undefined}
        onInput={(e) => {
          const el = e.target as HTMLInputElement;
          if (props.digits && /\D/.test(el.value)) el.value = el.value.replace(/\D/g, '');
          const next = el.value;
          setV(next);
          props.set(next);
        }}
      />
    </label>
  );
}

/** An amount, filled in with what Funn already knows. Emptying it goes back to that. */
function Amount(props: { label: string; value: number | undefined; onSave: (n: number | undefined) => void }) {
  const [v, setV] = useState(props.value != null ? amount(props.value) : '');
  return (
    <label class="bb-field">
      <span>{props.label}</span>
      <NumberInput
        class="bb-line-input"
        value={v}
        onText={(s) => {
          setV(s);
          const n = parseInput(s);
          props.onSave(n != null && n >= 0 ? n : undefined);
        }}
        onBlur={() => {
          if (!v.trim() && props.value != null) setV(amount(props.value));
        }}
      />
    </label>
  );
}
