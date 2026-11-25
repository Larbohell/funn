import type { BuyCost } from '../lib/cost';
import { kr } from '../lib/format';
import { t } from '../lib/i18n';
import { TIP, TIP_ROWS, tipRows } from './tips';

const r10 = (n: number) => Math.round(n / 10) * 10;

/**
 * The hover note behind "X kr etter rentefradrag": the tax break in plain
 * words, then the first month in the user's own numbers. The rows use the
 * figures as shown (rounded to 10 kr), so they add up to the line itself.
 */
export function afterTaxTip(cost: BuyCost, together: boolean): Record<string, string> {
  if (cost.incomplete || cost.taxDeduction <= 0) return {};
  const monthly = r10(cost.monthly);
  const after = r10(cost.monthlyAfterTax);
  const rows = tipRows([
    { label: t('afterTaxTipMonthly'), amount: kr(monthly) },
    { label: t('afterTaxTipInterest'), amount: kr(r10(cost.interest + cost.loanFee + cost.sharedInterest)) },
    { label: t('afterTaxTipBack'), amount: `−${kr(monthly - after)}` },
    { label: t('afterTax'), amount: kr(after), total: true },
  ]);
    const r = Math.round(cost.taxRate * 1000) / 10;
  const vars = { rate: `${String(r).replace('.', ',')} %`, rateEn: `${r} %` };
  return { [TIP]: t(together ? 'afterTaxTipTextTogether' : 'afterTaxTipText', vars), [TIP_ROWS]: rows };
}
