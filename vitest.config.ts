import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Mirrors vite.config.ts: the UI reads `__APP_VERSION__` (Welcome brand line),
// so jsdom component tests need the same define.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// The six files that dominate `npm test` (V3_HARDENING_PLAN F6), measured
// locally: smoke ~80 s, botStrength ~17 s, doubleDummyDifferential ~6 s,
// bridgeBotStrength ~5.5 s, strategist ~4 s, doubleDummy ~2.4 s. Every other
// file is under 2 s. They run in the `slow` project so the PR matrix can run
// `test:fast` on each Node line and `test:slow` once.
const SLOW = [
  'tests/smoke.test.ts',
  'tests/botStrength.test.ts',
  'tests/doubleDummyDifferential.test.ts',
  'tests/bridgeBotStrength.test.ts',
  'tests/strategist.test.ts',
  'tests/doubleDummy.test.ts',
];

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
    // A 15 s default: every ordinary case finishes in well under 5 s locally,
    // so this is ≥ 3× headroom for a slow CI machine while still failing a
    // hung async test fast. Vitest 5 enforces the per-test timeout on
    // synchronous tests too (Vitest 2 only raced async ones), so the genuinely
    // slow engine cases carry explicit budgets, each ≥ 3× (usually ≥ 4×) their
    // local duration: per-`it` timeouts in botStrength, bridgeBotStrength and
    // strategist, and the `slow` project below.
    testTimeout: 15_000,
    // `npm run test:coverage` (F7): v8 coverage of the shipped source, as a CI
    // artifact. No thresholds yet — they get set from the first measured run
    // so they gate regressions instead of an arbitrary number.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.d.ts'],
      reporter: ['text-summary', 'html', 'lcov', 'json-summary'],
      reportsDirectory: 'coverage',
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          include: ['tests/**/*.test.ts'],
          exclude: ['e2e/**', 'node_modules/**', ...SLOW],
          environment: 'node',
        },
      },
      {
        // The slow files above. The smoke suite plays 25 whole hands per game ×
        // bot synchronously; its Forecaster cases take ~12-22 s each locally
        // (Hearts, Sloppy Seconds slowest), so 90 s is ≥ 4× the slowest. Same
        // node environment as `engine`; the others keep their per-`it` budgets.
        extends: true,
        test: {
          name: 'slow',
          include: SLOW,
          environment: 'node',
          testTimeout: 90_000,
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
          // RTL's automatic cleanup keys off a global `afterEach`, which
          // `globals: false` withholds; setup.ts registers it for every file.
          setupFiles: ['tests/ui/setup.ts'],
        },
      },
    ],
  },
});
