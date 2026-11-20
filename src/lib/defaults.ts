import type { OffersState, Settings, TagDef } from './types';

export const DEFAULT_TAGS: TagDef[] = [
  { id: 'strong', color: 'green', builtIn: 'strong' },
  { id: 'maybe', color: 'yellow', builtIn: 'maybe' },
];

export const DEFAULT_SETTINGS: Settings = {
  locale: 'nb',
  theme: 'system',
  equity: 500_000,
  buyExtrasMonthly: 2_000,
  rentExtrasMonthly: 1_200,
  incomeMonthly: 0,
  rejectedInResults: 'collapse',
  showCardCost: true,
  budgetMonthly: 0,
  markOverBudget: true,
  markOverLimit: true,
  markPriceDrop: true,
  markSeen: true,
  keyboardSkim: true,
  keysCardOpen: true,
  autoCheck: false,
  autoCheckAsked: false,
  panelOpen: true,
  ledgerOpen: false,
  photoViewer: true,
  calendarLink: 'ics',
  tags: DEFAULT_TAGS,
  guideDone: false,
  together: false,
  myName: '',
  partner: { name: '', equity: 0, incomeMonthly: 0 },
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
