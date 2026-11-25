/**
 * Your month as one bar: pay is the whole width; grey is bokostnad (gone),
 * green is nedbetaling (into the loan), the rest is what's left for you. A
 * tick marks where the left-over you want begins. Past the tick turns amber
 * (tight); a dashed amber part shows what a rate three points higher would
 * add, but only when that crosses the tick (fragile).
 */
import { amount, kr } from '../lib/format';
import { pick } from '../lib/explain';
import type { MonthSplit } from '../lib/month';
import { TIP, TIP_ROWS, tipRows } from './tips';

const pc = (v: number, pay: number) => Math.max(0, Math.min(100, (v / pay) * 100));

export function MonthBar({ m, muted, class: cls }: { m: MonthSplit; muted?: boolean; class?: string }) {
  const home = m.bo + m.ned;
  const tick = m.want > 0 ? pc(m.pay - m.want, m.pay) : undefined;
  const bo = pc(m.bo, m.pay);
  const end = pc(home, m.pay);
  const ned = Math.max(0, end - bo);
  const hot = !muted && tick != null && end > tick ? { left: tick, width: end - tick } : !muted && home > m.pay ? { left: 0, width: 0 } : undefined;
  const ghostEnd = pc(home + m.extra, m.pay);
  const ghost = !muted && m.verdict === 'fragile' && ghostEnd > end ? { left: end, width: ghostEnd - end } : undefined;
  return (
    <span class={`bb-mb${muted ? ' bb-mb--muted' : ''}${cls ? ` ${cls}` : ''}`} aria-hidden="true">
      <i class="bb-mb-bo" style={{ width: `${bo}%` }} />
      <i class="bb-mb-ned" style={{ left: `${bo}%`, width: `${ned}%` }} />
      {hot && hot.width > 0 && <i class="bb-mb-hot" style={{ left: `${hot.left}%`, width: `${hot.width}%` }} />}
      {ghost && <i class="bb-mb-ghost" style={{ left: `${ghost.left}%`, width: `${ghost.width}%` }} />}
      {tick != null && <b class="bb-mb-tick" style={{ left: `${tick}%` }} />}
    </span>
  );
}

const r10 = (n: number) => Math.round(n / 10) * 10;

/** The month rounded to 10 kr so the rows add up to the pay: left takes the remainder. */
export function shown(m: MonthSplit) {
  const bo = r10(m.bo);
  const ned = r10(m.ned);
  return { pay: m.pay, bo, ned, left: m.pay - bo - ned, leftStress: m.pay - bo - ned - r10(m.extra), extra: r10(m.extra) };
}

/** "…, og det er mindre enn de 22 000 du ønsket deg." */
const lessThanWanted = (want: number) =>
  pick([
    `og det er mindre enn de ${amount(want)} du ønsket deg`,
    `which is less than the ${amount(want)} you wanted`,
    `og det er mindre enn de ${amount(want)} dere ønsket dere`,
  ]);

/** One line in plain words for a home that is tight or fragile; undefined when it fits. */
export function verdictWords(m: MonthSplit): string | undefined {
  const v = shown(m);
  if (m.verdict === 'tight') {
    if (m.left < 0)
      return pick([
        `Boligen koster mer enn du har utbetalt i måneden.`,
        `The home costs more than you take home each month.`,
        `Boligen koster mer enn dere har utbetalt i måneden.`,
      ]);
    return pick([
      `Du har ${kr(v.left)} igjen, ${kr(m.want - v.left)} mindre enn du ønsket deg.`,
      `You have ${kr(v.left)} left, ${kr(m.want - v.left)} less than you wanted.`,
      `Dere har ${kr(v.left)} igjen, ${kr(m.want - v.left)} mindre enn dere ønsket dere.`,
    ]);
  }
  if (m.verdict === 'fragile')
    return pick([
      `Stiger renta 3 poeng, blir det ${kr(v.extra)} mer i måneden. Da har du ${kr(v.leftStress)} igjen, ${lessThanWanted(m.want)}.`,
      `If the rate rises 3 points, it costs ${kr(v.extra)} more a month. Then you have ${kr(v.leftStress)} left, ${lessThanWanted(m.want)}.`,
      `Stiger renta 3 poeng, blir det ${kr(v.extra)} mer i måneden. Da har dere ${kr(v.leftStress)} igjen, ${lessThanWanted(m.want)}.`,
    ]);
  return undefined;
}

/** Short words for the card's verdict line. */
export function verdictShort(m: MonthSplit): string | undefined {
  if (m.verdict === 'tight')
    return m.left < 0
      ? pick(['Mer enn du har utbetalt', 'More than you take home', 'Mer enn dere har utbetalt'])
      : pick([`Mindre igjen enn de ${kr(m.want)} du ønsket deg`, `Less left than the ${kr(m.want)} you wanted`, `Mindre igjen enn de ${kr(m.want)} dere ønsket dere`]);
  if (m.verdict === 'fragile') return pick(['Blir trangt om renta stiger 3 poeng', 'Gets tight if the rate rises 3 points']);
  return undefined;
}

/** The hover note on a card's bar: the month in four rows, and the rate test. */
export function monthTip(m: MonthSplit, rent: boolean): Record<string, string> {
  const v = shown(m);
  const rows = rent
    ? [
        { label: pick(['Utbetalt', 'Take-home pay']), amount: amount(v.pay) },
        { label: pick(['Husleie', 'Rent']), amount: `−${amount(v.bo)}` },
        { label: pick(['Igjen til deg', 'Left for you', 'Igjen til dere']), amount: amount(v.left), total: true, warn: m.verdict === 'tight' },
      ]
    : [
        { label: pick(['Utbetalt', 'Take-home pay']), amount: amount(v.pay) },
        { label: pick(['Bokostnad', 'Living cost']), amount: `−${amount(v.bo)}` },
        { label: pick(['Nedbetaling', 'Paying down']), amount: `−${amount(v.ned)}` },
        { label: pick(['Igjen til deg', 'Left for you', 'Igjen til dere']), amount: amount(v.left), total: true, warn: m.verdict === 'tight' },
      ];
  let text = '';
  if (!rent && m.extra > 0) {
    text =
      m.want > 0 && v.leftStress < m.want
        ? pick([
            `Stiger renta 3 poeng, har du ${kr(v.leftStress)} igjen, ${lessThanWanted(m.want)}.`,
            `If the rate rises 3 points, you have ${kr(v.leftStress)} left, ${lessThanWanted(m.want)}.`,
            `Stiger renta 3 poeng, har dere ${kr(v.leftStress)} igjen, ${lessThanWanted(m.want)}.`,
          ])
        : pick([
            `Stiger renta 3 poeng, har du ${kr(v.leftStress)} igjen.`,
            `If the rate rises 3 points, you have ${kr(v.leftStress)} left.`,
            `Stiger renta 3 poeng, har dere ${kr(v.leftStress)} igjen.`,
          ]);
  } else if (m.verdict === 'tight') {
    text = verdictWords(m) ?? '';
  }
  return { [TIP]: text || pick(['Måneden din med denne boligen', 'Your month with this home', 'Måneden deres med denne boligen']), [TIP_ROWS]: tipRows(rows) };
}
