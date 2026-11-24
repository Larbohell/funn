import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

// Live measurements against finn.no. Not part of `npm test`: run with `npm run measure:relist`.
export default defineConfig({
  plugins: [WxtVitest()],
  test: { environment: 'node', include: ['scripts/measure/**/*.measure.ts'], testTimeout: 60 * 60 * 1000 },
});
