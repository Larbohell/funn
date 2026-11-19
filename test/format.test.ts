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
