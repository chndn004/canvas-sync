import { defineConfig, exports } from 'cf/config';
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'canvas-sync',
    entrypoint,
    compatibilityDate: '2026-12-01',
    assets: {
      // Serve the React app for unknown paths (e.g. /b/abc123); the Worker only handles sync.
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/parties/*'],
    },
    exports: {
      Board: exports.durableObject({ storage: 'sqlite' }),
    },
    observability: { enabled: true },
  },
});
