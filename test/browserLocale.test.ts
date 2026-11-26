import { describe, expect, it } from 'vitest';
import { browserLocale } from '../src/lib/browserLocale';

describe('browserLocale', () => {
  it('starts in bokmål for a Norwegian browser', () => {
    expect(browserLocale('nb', ['nb-NO', 'en'])).toBe('nb');
    expect(browserLocale('nn-NO', [])).toBe('nb');
    expect(browserLocale('no', undefined)).toBe('nb');
  });
  it('starts in bokmål when Norwegian is the first preferred page language', () => {
    expect(browserLocale('en-US', ['nb-NO', 'nb', 'en'])).toBe('nb');
  });
  it('starts in English otherwise', () => {
    expect(browserLocale('en-US', ['en-US', 'en'])).toBe('en');
    expect(browserLocale('de', ['de-DE'])).toBe('en');
    expect(browserLocale('en-GB', ['en-GB', 'nb'])).toBe('en');
    expect(browserLocale(undefined, undefined)).toBe('en');
  });
  it('does not mistake other languages for Norwegian', () => {
    expect(browserLocale('nl', ['nl-NL'])).toBe('en');
  });
});
