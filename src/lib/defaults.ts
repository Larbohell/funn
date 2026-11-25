import type { OffersState, Settings, TagDef } from './types';

export const DEFAULT_TAGS: TagDef[] = [
  { id: 'strong', color: 'green', builtIn: 'strong' },
  { id: 'maybe', color: 'yellow', builtIn: 'maybe' },
];

export const DEFAULT_SETTINGS: Settings = {
  locale: 'nb',
  aim: 'ask',
  theme: 'system',
  equity: 500_000,
  incomeMonthly: 0,
  incomeYearly: 0,
  leftMonthly: 0,
  budgetMonthly: 0,
  skimKeys: 'arrows',
  keysCardOpen: true,
  autoCheck: false,
  autoCheckAsked: false,
  panelOpen: true,
  ledgerOpen: false,
  monthOpen: false,
  photoViewer: true,
  twinPhotos: 'ask',
  calendarLink: 'ics',
  calendarAsked: false,
  tags: DEFAULT_TAGS,
  equityGiven: false,
  guideDone: false,
  guideOpen: false,
  together: false,
  myName: '',
  partner: { name: '', equity: 0, incomeMonthly: 0, incomeYearly: 0 },
  ownershipPct: 50,
  payBy: 'ownership',
  rentPayBy: 'equal',
};

/**
 * What the bank lends you until you type your own amount in Lånetilbud: an
 * example that still marks cards, so people find the number and change it.
 */
export const DEFAULT_BORROW = 3_000_000;

/** Repayment period for a new offer when the user leaves it blank. */
export const DEFAULT_YEARS = 30;

export const DEFAULT_OFFERS: OffersState = { amount: 0, offers: [] };
