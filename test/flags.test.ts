import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LISTING_TEXT_WARNINGS } from '../src/lib/flags';
import { CONDITION_VERSION, readCondition } from '../src/lib/finn/condition';
import { parseListing, parseListingPage } from '../src/lib/finn/parse-listing';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

// Warnings read from the broker's text are switched off until they are measured.
describe('listing-text warnings switched off', () => {
  it('ships off', () => {
    expect(LISTING_TEXT_WARNINGS).toBe(false);
  });

  it('reads no TG summary or cost notes from a listing that has them', () => {
    for (const name of ['sold-ad.html', 'buy-ad.html']) {
      const f = parseListingPage(fixture(name), 'buy').facts;
      expect(f.condition, name).toBeUndefined();
      expect(f.costNotes, name).toBeUndefined();
    }
  });

  it('ignores a TG summary stored by an earlier version', () => {
    expect(readCondition({ v: CONDITION_VERSION, tg3: 2, tg2: 20 })).toBeUndefined();
  });

  it('still reads the plain listing facts', () => {
    const f = parseListing(fixture('sold-ad.html'), 'buy');
    expect(f.askingPrice).toBeGreaterThan(0);
  });
});
