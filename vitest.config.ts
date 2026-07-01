import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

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
//
// Environment: engine tests run in the default `node` env (fast, no DOM).
// React component tests under `tests/ui/` need a DOM, so `environmentMatchGlobs`
// gives just that directory a `jsdom` environment — the heavy engine files stay
// node-only.
export default defineConfig({
  // The React plugin transforms JSX in the `tests/ui/**` component tests;
  // `resolve.extensions` mirrors vite.config.ts so the engine's `.js` import
  // specifiers resolve from `.ts`/`.tsx` sources without a build step. Both are
  // inert for the node-environment engine tests.
  plugins: [react()],
  resolve: {
    extensions: ['.tsx', '.ts', '.jsx', '.js'],
  },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Playwright lives under e2e/ — exclude so `npm test` stays node-only.
    exclude: ['e2e/**', 'node_modules/**'],
    // Only the React component tests (.tsx) need a DOM; the sibling
    // transport/view `.test.ts` files stay in the fast default node env.
    environmentMatchGlobs: [['tests/ui/**/*.tsx', 'jsdom']],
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
