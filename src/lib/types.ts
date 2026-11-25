/**
 * Data model.
 *
 * A TrackedListing is created the first time the user does something with a
 * listing (tags it, writes a note, saves or rejects it). Everything is kept in
 * browser.storage.local, one key per listing (`listing:<finnkode>`), so a
 * change in one tab only touches that listing.
 *
 * Tracking: `facts` is always the latest known state from Finn. Whenever new
 * facts arrive (a visit to the listing, a search result card, or the
 * background checker planned for the next phase) we diff the tracked fields
 * and append a ChangeEvent to `changes`. `checkedAt` records when Finn was
 * last consulted, so a background scheduler can pick the stalest listings.
 */

import type { CostNote } from './finn/shared-costs';

export type ListingKind = 'buy' | 'rent';

export type ListingStatus = 'active' | 'sold' | 'rented' | 'inactive';

export interface Viewing {
  /** ISO timestamp, start of the viewing. */
  start: string;
  /** ISO timestamp, end of the viewing, if known. */
  end?: string;
}

/** A photo or floor plan on Finn's image CDN. Only the address is kept,
 *  never the image itself. */
export interface Photo {
  /** images.finncdn.no URL in its size-neutral form (/dynamic/default/). */
  uri: string;
  /** The estate agent's caption. */
  caption?: string;
  w?: number;
  h?: number;
}

/** The condition report summary as the agent wrote it in the listing.
 *  See lib/finn/condition.ts: only set when it could be read with confidence. */
export interface ConditionFacts {
  /** Parser version (lib/finn/condition.ts CONDITION_VERSION). */
  v?: number;
  tg3?: number;
  tg2?: number;
  tg3Pct?: number;
  tg2Pct?: number;
  tg3Items?: string[];
}

/** What Finn tells us about a listing. Every field is optional because
 *  Finn's pages vary by listing type and change over time. */
export interface ListingFacts {
  title?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  /** Finn's neighbourhood label, e.g. "Tøyen". */
  localArea?: string;
  propertyType?: string;
  ownershipType?: string;
  rooms?: number;
  bedrooms?: number;
  /** Internal usable area (BRA-i) when available, else usable area. m². */
  area?: number;
  plotArea?: number;
  floor?: number;
  constructionYear?: number;
  energyLabel?: string;
  imageUrl?: string;
  lat?: number;
  lng?: number;
  viewings?: Viewing[];
  broker?: string;
  status?: ListingStatus;
  /** Floor plans, in Finn's order. Kept so Compare can show them side by side. */
  floorPlans?: Photo[];
  /** The agent's own page for the home, where the prospectus and condition
   *  report live (Finn's `prospectusView`). */
  prospectusUrl?: string;
  condition?: ConditionFacts;
  /**
   * The property's matrikkel numbers (Finn's `ad.cadastres`), one per plot,
   * as "kommune-gnr/bnr" plus ";s=<seksjonsnr>" and any other number Finn
   * gives (see finn/parse-listing.ts matrikkelKeys). The official ID of the
   * property, and of the flat itself when it has a seksjonsnummer. Used to
   * recognise relisted homes (relisting.ts).
   */
  matrikkel?: string[];
  /** The broker's own case number (oppdragsnummer, Finn's `externalAdId`). */
  caseNumber?: string;

  // Buying
  askingPrice?: number;
  totalPrice?: number;
  salesCosts?: number;
  sharedDebt?: number;
  sharedCostMonthly?: number;
  sharedAssets?: number;
  /** Kommunale avgifter, kr per year. */
  municipalFeesYearly?: number;
  /** Eiendomsskatt, kr per year. */
  estateTaxYearly?: number;
  /** The listing says its felleskostnader already pay the kommunale avgifter (see finn/shared-costs.ts). */
  municipalInShared?: boolean;
  /** The listing says its felleskostnader already pay the eiendomsskatt. */
  estateTaxInShared?: boolean;

  // Renting
  rentMonthly?: number;
  deposit?: number;
  /** Free text: what the rent includes ("strøm, internett"). */
  rentIncludes?: string;
  availableFrom?: string;
  availableTo?: string;
  furnishing?: string;
  petsAllowed?: boolean;

  /**
   * Sentences from the description about shared costs going up later
   * (see finn/shared-costs.ts). Read fresh from the page each visit and never
   * stored: sanitizeFacts drops it, so the book holds no broker text.
   */
  costNotes?: CostNote[];
}

/** Facts whose changes are worth telling the user about. */
export const TRACKED_FIELDS = [
  'askingPrice',
  'totalPrice',
  'sharedCostMonthly',
  'sharedDebt',
  'rentMonthly',
  'deposit',
  'status',
] as const satisfies readonly (keyof ListingFacts)[];

export type TrackedField = (typeof TRACKED_FIELDS)[number];

export interface ChangeEvent {
  at: number;
  field: TrackedField;
  from: number | string | null;
  to: number | string | null;
}

/** Per-listing values the user typed in, overriding Finn or the defaults. */
export interface CostOverrides {
  /** What the user expects to pay (bid), instead of the asking price. */
  price?: number;
  sharedCostMonthly?: number;
  salesCosts?: number;
  /** Municipal fees and property tax, per month. */
  municipalMonthly?: number;
  rentMonthly?: number;
  deposit?: number;
}

/** The user's own photo pick for a listing. */
export interface PhotoPicks {
  /** Pinned photos, in the order the user chose. The first is the cover. */
  pinned: Photo[];
  /** Photo URIs the user hid. */
  hidden: string[];
  /**
   * The listing's first photo the user hasn't hidden, noted when photos are
   * hidden or shown, so the book can show it when Finn's cover is hidden.
   */
  fallback?: Photo;
}

export interface Rejection {
  at: number;
  reason?: string;
}

/** An earlier Finn listing of the same home, folded into this one (relisted). */
export interface PreviousListing {
  /** finnkode of the earlier listing. */
  id: string;
  /** When the user first did something with the earlier listing. */
  addedAt: number;
  /** Last asking price (or rent) we saw on the earlier listing. */
  price?: number;
  status?: ListingStatus;
  /** Set if the user had ruled the earlier listing out. */
  rejected?: Rejection;
}

export interface TrackedListing {
  id: string;
  kind: ListingKind;
  url: string;
  facts: ListingFacts;
  note: string;
  /** Tag ids, see TagDef. */
  tags: string[];
  rejected?: Rejection;
  overrides: CostOverrides;
  photos?: PhotoPicks;
  /** First time the user interacted with the listing. */
  addedAt: number;
  /** Last time facts or user data changed. */
  updatedAt: number;
  /** Last time fresh facts were read from Finn. */
  checkedAt?: number;
  changes: ChangeEvent[];
  /** Viewing starts (ISO) the user has added to their calendar from the app. */
  calendar?: string[];
  /** Earlier listings of the same home whose notes and history were moved here, oldest first. */
  previous?: PreviousListing[];
}

export type TagColor = 'green' | 'yellow' | 'blue' | 'pink' | 'orange' | 'grey';

export interface TagDef {
  id: string;
  /** Custom label. Built-in tags leave this empty and use a translation. */
  label?: string;
  color: TagColor;
  builtIn?: 'strong' | 'maybe';
}

export type Locale = 'nb' | 'en';

export type CalendarLink = 'ics' | 'google' | 'outlook' | 'office';

/** What the user is looking for: a home to buy or one to rent. 'ask' until known. */
export type Aim = 'ask' | ListingKind;

export interface Settings {
  locale: Locale;
  /**
   * Buying or renting, for this home hunt. Set by the walk-through in
   * Finances, guessed from the homes saved (all one kind), or chosen in
   * Settings. Decides which homes Boliger lists and what Finances asks.
   */
  aim: Aim;
  /** Light or dark paper; 'system' follows the computer in the book and Finn's page on finn.no. */
  theme: 'system' | 'light' | 'dark';
  /** Egenkapital available, kr. */
  equity: number;
  /** Net monthly pay ("Utbetalt i måneden"), the first person's. What's left after the home is counted from it. 0 = not set. */
  incomeMonthly: number;
  /** Gross yearly income, the first person's. Only used while the bank's amount isn't typed: banks lend at most 5× it. 0 = not set. */
  incomeYearly: number;
  /** "Ønsker å ha igjen": what you (both, when together) want left each month once the home is paid. 0 = not set. */
  leftMonthly: number;
  /** Legacy "Budsjett i måneden". Read only to work out leftMonthly (pay − budget) until that is set. */
  budgetMonthly: number;
  /** Keys for next and previous home on search pages: Up/Down arrows, or J and K. */
  skimKeys: 'arrows' | 'jk';
  /** The key card on search pages is open (true) or folded to a small tab. */
  keysCardOpen: boolean;
  /** Re-check followed listings on Finn in the background. */
  autoCheck: boolean;
  /**
   * The user has answered whether to re-check (asked on their first save, or
   * by using the setting). Until then autoCheck reads as off.
   */
  autoCheckAsked: boolean;
  /** Listing page panel open or tucked away. */
  panelOpen: boolean;
  /** Cost breakdown in the listing panel expanded. */
  ledgerOpen: boolean;
  /** The panel's month breakdown (bokostnad, nedbetaling, igjen) is unfolded. */
  monthOpen: boolean;
  /** How "Add to calendar" works: download an .ics file, or open a web calendar. */
  /** Clicks on the photos in Finn's listing open our own viewer. */
  photoViewer: boolean;
  /**
   * Search cards Finn draws with two small photos side by side: show them
   * that way ('two') or with one big photo like the others ('one'). 'ask'
   * until the user has answered the question on the first such card.
   */
  twinPhotos: 'ask' | 'two' | 'one';
  calendarLink: CalendarLink;
  /** The user has answered which calendar to use (asked on their first "Add to calendar"). */
  calendarAsked: boolean;
  tags: TagDef[];
  /** The user has typed their equity, even if it happens to equal the example amount. */
  equityGiven: boolean;
  /** The walk-through in Finances was finished or skipped. */
  guideDone: boolean;
  /** The walk-through opened by itself and hasn't been finished or skipped: it
   *  stays the whole page, also after leaving half-way. */
  guideOpen: boolean;
  /** Buying with someone else. The fields above are then the first person's. */
  together: boolean;
  /** The first person's name, when buying together. Empty = "Du". */
  myName: string;
  /** The other buyer. Only used when `together`. */
  partner: Buyer;
  /** The first person's ownership share, in percent. */
  ownershipPct: number;
  /** How the two split the monthly cost. */
  payBy: 'ownership' | 'income' | 'equal';
  /** How the two split the rent when they rent together (nobody owns a rental). */
  rentPayBy: 'income' | 'equal';
  /**
   * Household totals (both buyers when together). Filled in when read, with
   * `loan`; never stored. Costs and the borrowing limit use these.
   */
  household?: Household;
  /**
   * The loan the costs use: the selected offer's terms. Filled in when read
   * (see ui/state.ts useSettings and lib/finance.ts), never stored.
   */
  loan?: LoanTerms;
  /**
   * What the bank lends you (Lånetilbud's "Banken låner deg opptil"), or the
   * example amount until you type one. Filled in when read, never stored.
   */
  canBorrow?: number;
  /** `canBorrow` is the user's own (typed, or 5× their gross income), not the example. */
  canBorrowSet?: boolean;
  /** Where `canBorrow` comes from. Filled in when read, never stored. */
  canBorrowFrom?: 'offer' | 'income' | 'example';
  /** The user has given their equity (see lib/finance.ts equitySet). Filled in when read, never stored. */
  equitySet?: boolean;
}

export interface Buyer {
  name: string;
  equity: number;
  incomeMonthly: number;
  /** Gross yearly income. 0 or missing = not given. */
  incomeYearly?: number;
}

export interface Household {
  equity: number;
  incomeMonthly: number;
  incomeYearly?: number;
}

/** Rate, term and fee of the offer the monthly costs use. */
export interface LoanTerms {
  offerId: string;
  bank: string;
  ratePct: number;
  years: number;
  feeMonthly: number;
}

export interface LoanOffer {
  id: string;
  bank: string;
  ratePct: number;
  feeMonthly: number;
  setupFee: number;
  years: number;
  note?: string;
}

export interface OffersState {
  /** Loan amount the offers are compared for. 0 = derive from settings. */
  amount: number;
  offers: LoanOffer[];
  /** The offer the monthly costs use. Missing or stale = the first offer. */
  selected?: string;
}
