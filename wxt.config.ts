import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import { BRAND } from './src/brand';

export default defineConfig({
  srcDir: '.',
  entrypointsDir: 'entrypoints',
  publicDir: 'public',
  manifestVersion: 3,
  // AMO reviews the sources zip; leave out store art and test harnesses.
  zip: { excludeSources: ['store/**', 'e2e/**', '.github/**', 'scripts/**', 'site/**'] },
  vite: () => ({
    plugins: [preact()],
    ...(process.env.NOMINIFY ? { build: { minify: false } } : {}),
  }),
  manifest: ({ browser }) => ({
    name: BRAND.name,
    description: '__MSG_extDescription__',
    default_locale: 'en',
    permissions: ['storage', 'alarms'],
    host_permissions: ['https://www.finn.no/*'],
    // Tighter than the MV3 default: no plugins, images only from Finn's CDN
    // and Kartverket's map tiles (the map in the book), network only to
    // finn.no and Entur (travel time, off until the user turns it on).
    // Nothing is loaded from anywhere else.
    content_security_policy: {
      extension_pages:
        "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; " +
        "img-src 'self' data: https://images.finncdn.no https://cache.kartverket.no; connect-src 'self' https://www.finn.no https://api.entur.io; style-src 'self'",
    },
    action: {
      default_title: BRAND.name,
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: BRAND.geckoId,
              // 140 (ESR) is the first desktop version that knows data_collection_permissions.
              strict_min_version: '140.0',
              // Travel time sends home and place positions to Entur, only after the
              // user turns it on; Firefox then asks for this consent too.
              data_collection_permissions: { required: ['none'], optional: ['locationInfo'] },
            },
            // Not offered on Android (finn.no's mobile layout differs), but the key
            // keeps web-ext lint quiet about the Android minimum for data consent.
            gecko_android: { strict_min_version: '142.0' },
          },
        }
      : {}),
  }),
});
