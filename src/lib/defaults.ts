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
  grossIncomeYearly: 0,
  otherDebt: 0,
  rejectedInResults: 'collapse',
  showCardCost: true,
  budgetMonthly: 0,
  markOverBudget: true,
  markOverLimit: true,
  markPriceDrop: true,
  markSeen: true,
  wantBedrooms: 0,
  wantArea: 0,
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
  partner: { name: '', equity: 0, grossIncomeYearly: 0, otherDebt: 0, incomeMonthly: 0 },
  ownershipPct: 50,
  payBy: 'ownership',
  rentPayBy: 'equal',
};

/** Repayment period for a new offer when the user leaves it blank. */
export const DEFAULT_YEARS = 30;

export const DEFAULT_OFFERS: OffersState = { amount: 0, offers: [] };
