import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A lost closing brace (easy to get from a merge) silently swallows every
// rule after it, so check that each stylesheet's braces balance.
describe('stylesheets', () => {
  const dir = join(__dirname, '..', 'src', 'styles');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.css'))) {
    it(`${f} has balanced braces`, () => {
      const css = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      let depth = 0;
      for (const ch of css) {
        if (ch === '{') depth++;
        if (ch === '}') depth--;
        expect(depth).toBeGreaterThanOrEqual(0);
      }
      expect(depth).toBe(0);
    });
  }
});
