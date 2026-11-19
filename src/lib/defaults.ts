import type { OffersState, Settings, TagDef } from './types';

export const DEFAULT_TAGS: TagDef[] = [
  { id: 'strong', color: 'green', builtIn: 'strong' },
  { id: 'maybe', color: 'yellow', builtIn: 'maybe' },
];

export const DEFAULT_SETTINGS: Settings = {
  locale: 'auto',
  equity: 500_000,
  ratePct: 5.0,
  years: 30,
  loanFeeMonthly: 50,
  buyExtrasMonthly: 2_000,
  rentExtrasMonthly: 1_200,
  incomeMonthly: 0,
  rejectedInResults: 'collapse',
  showCardCost: true,
  autoCheck: true,
  panelOpen: true,
  ledgerOpen: false,
  tags: DEFAULT_TAGS,
};

export const DEFAULT_OFFERS: OffersState = { amount: 0, offers: [] };
