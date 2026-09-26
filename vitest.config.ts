import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Mirrors vite.config.ts: the UI reads `__APP_VERSION__` (Welcome brand line),
// so jsdom component tests need the same define.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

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
// React component tests under `tests/ui/*.tsx` need a DOM, so a second
// project (Vitest 5 dropped `environmentMatchGlobs` in favour of `projects`)
// gives just those files a `jsdom` environment — the heavy engine files stay
// node-only. Both projects extend this root config (plugins, resolve).
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __GIT_SHA__: JSON.stringify('test'),
  },
  // The React plugin transforms JSX in the `tests/ui/**` component tests;
  // `resolve.extensions` mirrors vite.config.ts so the engine's `.js` import
  // specifiers resolve from `.ts`/`.tsx` sources without a build step. Both are
  // inert for the node-environment engine tests.
  plugins: [react()],
  resolve: {
    extensions: ['.tsx', '.ts', '.jsx', '.js'],
  },
  test: {
    // Playwright lives under e2e/ — exclude so `npm test` stays node-only.
    exclude: ['e2e/**', 'node_modules/**'],
    pool: 'threads',
    globals: false,
    reporters: 'default',
    // The smoke and bot-strength files run whole matches synchronously; a
    // single case can take ~30 s (Hearts × Forecaster). Vitest 5 enforces the
    // per-test timeout on synchronous tests too (Vitest 2 only raced async
    // ones), so the default 5 s would fail them. This is a budget for the
    // known-slow engine cases, not a change to what they assert.
    testTimeout: 120_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // Only the React component tests (.tsx) need a DOM; the sibling
        // transport/view `.test.ts` files stay in the fast node project.
        extends: true,
        test: {
          name: 'ui',
          include: ['tests/ui/**/*.test.tsx'],
          environment: 'jsdom',
        },
      },
    ],
  },
});
