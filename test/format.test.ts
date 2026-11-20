import { describe, expect, it } from 'vitest';
import { weekdayTime } from '../src/lib/format';

describe('weekdayTime', () => {
  it('shows viewings in Norwegian time whatever the computer clock says', () => {
    // Finn stores viewings in UTC; 16:00Z in November is 17:00 in Oslo.
    expect(weekdayTime('2026-11-25T16:00:00Z')).toContain('17:00');
    // Summer time: 16:00Z in June is 18:00 in Oslo.
    expect(weekdayTime('2026-06-10T16:00:00Z')).toContain('18:00');
  });
});

describe('counts in sentences', () => {
  it('writes one to twelve as words, then digits, and "begge"-style strings stay separate', async () => {
    const { countWord, setLocale, t } = await import('../src/lib/i18n');
    setLocale('nb');
    expect(countWord(3)).toBe('tre');
    expect(countWord(12)).toBe('tolv');
    expect(countWord(13)).toBe('13');
    expect(t('planExportHint', { n: 3 })).toContain('alle tre visningene');
    expect(t('planNoViewing', { n: 4 })).toMatch(/^Fire av boligene/);
    expect(t('planNoViewing', { n: 20 })).toMatch(/^20 av boligene/);
    expect(t('planExportHintTwo')).toContain('begge visningene');
    setLocale('en');
    expect(t('planExportHint', { n: 5 })).toContain('all five viewings');
    setLocale('nb');
  });
});

import { tidyCaps } from '../src/lib/format';
describe('tidyCaps', () => {
  it('softens an all-caps address and leaves normal ones alone', () => {
    expect(tidyCaps('FROSTVEIEN 17')).toBe('Frostveien 17');
    expect(tidyCaps('ØVRE SKØYEN 12B')).toBe('Øvre Skøyen 12B');
    expect(tidyCaps('Eugenies gate 8 B')).toBe('Eugenies gate 8 B');
    expect(tidyCaps('AB')).toBe('AB');
    expect(tidyCaps(undefined)).toBeUndefined();
  });
});
