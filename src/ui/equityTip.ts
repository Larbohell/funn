import type { BuyCost } from '../lib/cost';
import { kr } from '../lib/format';
import { t } from '../lib/i18n';
import { TIP, TIP_ROWS, tipRows } from './tips';

/**
 * The hover note behind "Du mangler X kr i egenkapital": the lending rule in
 * one sentence, then the user's own numbers as a small ledger.
 */
export function equityTip(cost: BuyCost, together: boolean): Record<string, string> {
  const debt = cost.sharedDebt > 0 ? cost.sharedDebt : 0;
  const base = cost.price + debt;
  // The share of the price, as the cost model counted it (so the rows always add up).
  const tenPct = Math.max(0, cost.equityNeeded - cost.salesCosts);
  const text = t(together ? 'equityTipTextTogether' : 'equityTipText', { debt: debt ? t('equityTipDebt') : '' });
  const rows = tipRows([
    { label: t('equityTipTenPct', { amount: kr(base) }), amount: kr(tenPct) },
    // A search card only has Finn's total price, so its costs can be a guess; say so.
    { label: t(cost.salesCostsSource === 'estimate' ? 'equityTipCostsEstimate' : 'equityTipCosts'), amount: kr(cost.salesCosts) },
    { label: t(together ? 'equityTipNeedTogether' : 'equityTipNeed'), amount: kr(cost.equityNeeded), total: true },
    { label: t(together ? 'equityTipHaveTogether' : 'equityTipHave'), amount: kr(cost.equity) },
    { label: t(together ? 'equityTipShortTogether' : 'equityTipShort'), amount: kr(cost.equityShortfall), total: true, warn: true },
  ]);
  return { [TIP]: text, [TIP_ROWS]: rows };
}
