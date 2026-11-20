/**
 * "Shared costs ahead": what the listing's description says about shared
 * costs going up later (lib/finn/shared-costs.ts), in red pen, each with the
 * broker's own sentence quoted so the user can judge it.
 */
import { date } from '../lib/format';
import { getLocale, t } from '../lib/i18n';
import type { CostNote } from '../lib/finn/shared-costs';

function headline(n: CostNote): string {
  switch (n.kind) {
    case 'interestOnly':
      if (n.endDate) return t('ioUntil', { when: date(n.endDate) });
      if (n.endYear) return t('ioUntil', { when: String(n.endYear) });
      if (n.years) return n.years === 1 ? t('ioYearsOne') : t('ioYears', { n: n.years });
      return t('ioPlain');
    case 'costRise':
      if (n.debt) return t('debtRise');
      if (n.pct != null) return t('riseBy', { pct: getLocale() === 'nb' ? `${String(n.pct).replace('.', ',')} %` : `${n.pct}%` });
      return t('rise');
    case 'plannedWork':
      return t('plannedWork');
  }
}

export function CostNotes({ notes }: { notes: CostNote[] | undefined }) {
  if (!notes?.length) return null;
  const explained = new Set<string>();
  return (
    <section class="bb-p-sec bb-ahead" aria-label={t('costAhead')}>
      <h3 class="bb-h">{t('costAhead')}</h3>
      <ul class="bb-ahead-list">
        {notes.map((n, i) => {
          // Explain each kind once, under its first note.
          const explain = n.kind === 'interestOnly' ? 'ioExplain' : n.kind === 'plannedWork' ? 'plannedWorkExplain' : undefined;
          const showExplain = explain && !explained.has(explain);
          if (explain) explained.add(explain);
          return (
            <li key={i}>
              <p class="bb-ahead-head">{headline(n)}</p>
              {[n.quote, ...(n.more ?? [])].map((q) => (
                <blockquote class="bb-ahead-quote" key={q} aria-label={t('fromListing')}>
                  {q}
                </blockquote>
              ))}
              {showExplain && <p class="bb-ahead-explain">{t(explain)}</p>}
            </li>
          );
        })}
      </ul>
      <p class="bb-hint">{t('costAheadHint')}</p>
    </section>
  );
}
