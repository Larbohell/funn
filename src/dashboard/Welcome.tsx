import { ArrowLeft, ArrowRight, Bookmark, Calculator, Columns3, FileSearchCorner, NotebookPen, Tag, X } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { BRAND } from '../brand';
import { aimKind } from '../lib/aim';
import { pick } from '../lib/explain';
import { financesUnknown } from '../lib/finance';
import { t } from '../lib/i18n';
import { saveSettings } from '../lib/store';
import type { ListingKind, Settings } from '../lib/types';
import { AimTiles } from './Aim';
import { go } from './App';

/** Opened right after install (the background opens `#welcome`). */
const firstRun = location.hash === '#welcome';

type Stage = 'aim' | 'money' | 'ready';

/**
 * Where a new hunt stands: buying or renting not said yet, then the user's
 * own numbers (so the first search already shows what homes cost them),
 * then ready. Each is answered once; "Senere" counts as an answer.
 */
export function welcomeStage(s: Settings): Stage {
  if (s.aim === 'ask') return 'aim';
  if (s.guideDone) return 'ready';
  if (aimKind(s) === 'buy') return financesUnknown(s) ? 'money' : 'ready';
  return s.budgetMonthly > 0 || s.together ? 'ready' : 'money';
}

/**
 * The overview before anything is saved: onboarding on the first visit, a
 * warm empty page after. It keeps people here until the extension knows
 * enough to be useful, and only then points quietly to finn.no.
 */
export function Welcome({ settings }: { settings: Settings }) {
  const stage = welcomeStage(settings);
  const kind = aimKind(settings);
  return (
    <section class="bb-empty bb-welcome" data-bb-stage={stage}>
      {stage === 'aim' && <AimStage />}
      {stage === 'money' && <MoneyStage kind={kind} />}
      {stage === 'ready' && <ReadyStage settings={settings} kind={kind} />}
      <PinTip />
    </section>
  );
}

const title = () => (firstRun ? t('welcomeTitle') : t('emptyTitle'));

function AimStage() {
  return (
    <>
      <h2 class="bb-serif">{title()}</h2>
      <p>
        {pick([
          'Her samler du boligene du vil huske, med egne notater og automatisk kalkulasjon av månedlige kostnader.',
          'This is where you keep the homes you want to remember, with your own notes and monthly costs worked out for you.',
        ])}
      </p>
      <h3 class="bb-welcome-q bb-serif">{pick(['Skal du kjøpe eller leie?', 'Are you buying or renting?'])}</h3>
      <AimTiles onPick={(aim) => saveSettings({ aim })} />
      <p class="bb-small bb-muted bb-welcome-after">{pick(['Du kan bytte senere i innstillingene.', 'You can switch later in Settings.'])}</p>
    </>
  );
}

function MoneyStage({ kind }: { kind: ListingKind }) {
  const buy = kind === 'buy';
  return (
    <>
      <h2 class="bb-serif">{title()}</h2>
      <button type="button" class="bb-link bb-small bb-welcome-back" onClick={() => saveSettings({ aim: 'ask' })}>
        <ArrowLeft aria-hidden="true" />
        {pick(['Tilbake', 'Back'])}
      </button>
      <h3 class="bb-welcome-q bb-serif">
        {buy ? pick(['Først: økonomien din', 'First: your finances']) : pick(['Først: budsjettet ditt', 'First: your budget'])}
      </h3>
      <p>
        {buy
          ? pick([
              'Med egenkapitalen og lånetilbudet ditt viser vi hva hver bolig faktisk koster deg i måneden, rett i søket på finn.no.',
              'With your equity and loan offer we show what each home really costs you a month, right in the search on finn.no.',
            ])
          : pick([
              'Legg inn hva du vil bruke på husleie, så ser du med en gang hvilke boliger som passer.',
              'Add what you want to spend on rent, and you see at once which homes fit.',
            ])}
      </p>
      <p class="bb-row bb-welcome-actions">
        <button type="button" class="bb-btn bb-btn--primary" data-bb-welcome="setup" onClick={() => go('money', ['start'])}>
          <Calculator aria-hidden="true" />
          {buy ? pick(['Sett opp økonomien', 'Set up your finances']) : pick(['Sett opp budsjettet', 'Set up your budget'])}
        </button>
        <button type="button" class="bb-link bb-small" data-bb-welcome="later" onClick={() => saveSettings({ guideDone: true, guideOpen: false })}>
          {pick(['Senere', 'Later'])}
        </button>
      </p>
    </>
  );
}

function ReadyStage({ settings, kind }: { settings: Settings; kind: ListingKind }) {
  const buy = kind === 'buy';
  const we = settings.together;
  return (
    <>
      <h2 class="bb-serif">
        {firstRun ? (we ? pick(['Da er dere klare', 'You’re all set']) : pick(['Da er du klar', 'You’re all set'])) : t('emptyTitle')}
      </h2>
      <p>
        {we
          ? pick(['Boligene dere lagrer på finn.no havner her.', 'The homes you save on finn.no land here.'])
          : pick(['Boligene du lagrer på finn.no havner her.', 'The homes you save on finn.no land here.'])}
      </p>
      <div class="bb-welcome-figs">
        <figure class="bb-welcome-fig">
          <ListingSketch kind={kind} />
          <figcaption>
            <strong>{pick(['På en bolig', 'On a listing'])}</strong>
            {pick(['Notater, merkelapper og hva boligen koster i måneden, ved siden av annonsen.', 'Notes, tags and what the home costs a month, next to the listing.'])}
          </figcaption>
        </figure>
        <figure class="bb-welcome-fig">
          <CardSketch kind={kind} />
          <figcaption>
            <strong>{pick(['I søket', 'In search results'])}</strong>
            {pick(['Lagre, merk eller velg bort rett fra søkeresultatene.', 'Save, tag or rule out homes straight from the search results.'])}
          </figcaption>
        </figure>
      </div>
      {buy && financesUnknown(settings) && (
        <p class="bb-small bb-muted">
          {pick(['Frem til ', 'Until '])}
          <button type="button" class="bb-link" onClick={() => go('money')}>
            {pick(['du legger inn økonomien din', 'you add your finances'])}
          </button>
          {pick([', regner vi med eksempeltall.', ', we use example numbers.'])}
        </p>
      )}
      <p class="bb-small bb-welcome-finn">
        <a
          class="bb-link"
          href={buy ? 'https://www.finn.no/realestate/homes/search.html' : 'https://www.finn.no/realestate/lettings/search.html'}
          target="_blank"
          rel="noopener"
        >
          {buy ? pick(['Boliger til salgs på finn.no', 'Homes for sale on finn.no']) : pick(['Boliger til leie på finn.no', 'Homes for rent on finn.no'])}
          <ArrowRight aria-hidden="true" />
        </a>
      </p>
    </>
  );
}

/**
 * A listing page in miniature: the page itself as quiet shapes, our panel
 * beside it in the real type and colours. Made of markup, not a picture of
 * any real listing.
 */
function ListingSketch({ kind }: { kind: ListingKind }) {
  const buy = kind === 'buy';
  return (
    <div class="bb-sk bb-sk-listing" aria-hidden="true">
      <div class="bb-sk-page">
        <span class="bb-sk-photo" />
        <span class="bb-sk-line" style="width:70%" />
        <span class="bb-sk-line" style="width:48%" />
        <span class="bb-sk-line" style="width:58%" />
      </div>
      <div class="bb-sk-panel">
        <span class="bb-sk-addr">{buy ? 'Kirkeveien 12 B' : 'Tollbugata 4'}</span>
        <span class="bb-sk-place">{buy ? 'Majorstuen, Oslo' : 'Sentrum, Bergen'}</span>
        <span class="bb-sk-sum">
          <span class="bb-num">{buy ? '28 790 kr' : '14 500 kr'}</span> <small>{pick(['i måneden', 'a month'])}</small>
        </span>
        <span class="bb-sk-tags">
          <span class="bb-sk-tag bb-sk-tag--green">{pick(['Sterk kandidat', 'Strong candidate'])}</span>
          <span class="bb-sk-tag bb-sk-tag--yellow">{pick(['Kanskje', 'Maybe'])}</span>
        </span>
        <span class="bb-sk-note">{pick(['Morgensol på kjøkkenet', 'Morning sun in the kitchen'])}</span>
        <span class="bb-sk-rule" />
      </div>
    </div>
  );
}

/** A search card in miniature: the card as quiet shapes, our bar under it with its real icons. */
function CardSketch({ kind }: { kind: ListingKind }) {
  const buy = kind === 'buy';
  return (
    <div class="bb-sk bb-sk-card" aria-hidden="true">
      <span class="bb-sk-photo" />
      <span class="bb-sk-line" style="width:76%" />
      <span class="bb-sk-line" style="width:40%" />
      <span class="bb-sk-bar">
        <span class="bb-sk-cost">
          ≈ <span class="bb-num">{buy ? '28 800 kr' : '14 500 kr'}</span>
          <small>{t('perMonth')}</small>
        </span>
        <span class="bb-sk-icons">
          <FileSearchCorner />
          <Bookmark />
          <Columns3 />
          <Tag />
          <NotebookPen />
          <X />
        </span>
      </span>
    </div>
  );
}

/**
 * How to pin the extension, only while it isn't pinned. Where the browser
 * can't tell, it shows on the first visit only.
 */
function PinTip() {
  const pinned = usePinned();
  if (pinned === true || (pinned === undefined && !firstRun)) return null;
  return <p class="bb-small bb-muted bb-pin-tip">{t('pinTip', { app: BRAND.name })}</p>;
}

type UserSettingsApi = { getUserSettings?: () => Promise<{ isOnToolbar?: boolean }> };

/** Is the extension pinned to the toolbar? Undefined when the browser can't say. */
function usePinned(): boolean | undefined {
  const [pinned, setPinned] = useState<boolean>();
  useEffect(() => {
    const api = (browser as unknown as { action?: UserSettingsApi }).action;
    if (!api?.getUserSettings) return;
    const read = () =>
      api.getUserSettings!()
        .then((u) => setPinned(typeof u?.isOnToolbar === 'boolean' ? u.isOnToolbar : undefined))
        .catch(() => setPinned(undefined));
    void read();
    // Pinning happens in the browser's own menu; look again on coming back.
    const on = () => document.visibilityState === 'visible' && void read();
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('focus', on);
    };
  }, []);
  return pinned;
}
