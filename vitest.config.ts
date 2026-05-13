import { defineConfig } from 'vitest/config';

// Vitest config.
//
// File-level parallelism via `pool: 'threads'`: each test file runs in its
// own worker thread so smoke + Strategist + botStrength (the three heaviest
// files) can overlap. The engine is pure (no shared mutable globals) so
// parallel files are safe.
//
// `singleThread: false` is the default but stated explicitly here for
// clarity. To debug a flake, set `pool: 'forks'` and `singleFork: true`
// (or run a single file: `npx vitest run tests/<file>`).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Playwright lives under e2e/ — exclude so `npm test` stays node-only.
    exclude: ['e2e/**', 'node_modules/**'],
    pool: 'threads',
    poolOptions: {
      threads: {
        singleThread: false,
      },
    },
    globals: false,
    reporters: 'default',
  },
});
