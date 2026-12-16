// ESLint flat config.
//
// Uses the @typescript-eslint plugin in v8 flat-config form. We don't pull in
// the meta-package `typescript-eslint` to keep the dependency surface small;
// configs.recommended is exposed off the plugin directly.
//
// Scope (V3_HARDENING_PLAN F8): `npm run lint` covers src, tests, bench, bin,
// e2e, worker/src and the root config files. Environment globals come from
// the `globals` package per directory, so `no-undef` still enforces the
// boundary (no browser globals in the engine, no Node globals in the UI).

import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';

// Files that run in a browser (or jsdom): the UI and the UI-touching tests.
const BROWSER_FILES = [
  'src/ui/**/*.ts',
  'src/ui/**/*.tsx',
  'tests/handoff.test.ts',
  'tests/persistence.test.ts',
  'tests/replay.test.ts',
  'tests/tournament.test.ts',
  'tests/botTrajectory.test.ts',
  'tests/ui/**/*.ts',
  'tests/ui/**/*.tsx',
];

// The Workers runtime: service-worker globals plus the Cloudflare classes
// `@cloudflare/workers-types` declares as values.
const WORKER_GLOBALS = {
  ...globals.serviceworker,
  DurableObject: 'readonly',
  DurableObjectState: 'readonly',
  DurableObjectNamespace: 'readonly',
  DurableObjectStub: 'readonly',
  ExecutionContext: 'readonly',
  WebSocketPair: 'readonly',
  WebSocketRequestResponsePair: 'readonly',
  ScheduledController: 'readonly',
};

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'playwright-report/**', 'test-results/**', 'worker/node_modules/**'],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
      // Engine, server, bench, bin and the engine tests run under Node (tsx /
      // Vitest); the universal fetch/URL/TextEncoder globals are in here too.
      globals: { ...globals.node },
    },
    plugins: { '@typescript-eslint': tsPlugin },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'off',
    },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node } },
  },
  {
    // Type-aware rules for the shipped code (F8). `projectService` resolves
    // each file's nearest tsconfig (root, src/ui/ or worker/), so these see the
    // same types `npm run typecheck` does. A dropped promise or an async
    // callback where a sync one is expected is a silent bug in a reducer or a
    // transport; a non-exhaustive switch over a union is how a new phase or
    // message kind goes unhandled.
    files: ['src/**/*.ts', 'src/**/*.tsx', 'worker/src/**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    // Worker tests drive the Durable Object class under a fake runtime: the
    // fetch-API globals Node provides plus the Workers types they stand in for.
    files: ['tests/worker/**/*.ts'],
    languageOptions: { globals: WORKER_GLOBALS },
  },
  {
    // The Worker runtime has no Node globals (no `process`, no `Buffer`).
    files: ['worker/src/**/*.ts'],
    languageOptions: {
      globals: {
        ...WORKER_GLOBALS,
        ...Object.fromEntries(
          Object.keys(globals.node)
            .filter((k) => !(k in WORKER_GLOBALS))
            .map((k) => [k, 'off']),
        ),
      },
    },
  },
  {
    // UI code runs in the browser; window/document/HTMLElement live here.
    files: BROWSER_FILES,
    languageOptions: {
      globals: {
        ...globals.browser,
        // React via the new JSX transform; `React.CSSProperties` etc. are
        // referenced as types but no `import React` is needed at runtime.
        React: 'readonly',
        JSX: 'readonly',
        // Build-time constant (vite.config.ts / vitest.config.ts `define`).
        __APP_VERSION__: 'readonly',
        __GIT_SHA__: 'readonly',
      },
    },
  },
  {
    // The service worker: plain JavaScript that runs as written, in a worker
    // scope. `BUILD` is the one line the build puts above it (vite.config.ts).
    files: ['src/ui/sw.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker, BUILD: 'readonly' } },
  },
  {
    // Playwright specs run in Node but hand callbacks to the page
    // (`page.evaluate`, `addInitScript`), which reference browser globals.
    files: ['e2e/**/*.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // The two classic hook rules only (E11), at `warn` so a new finding
    // shows in review without blocking CI. The v7 React Compiler rules stay
    // off: the UI is not compiled with it. Deliberately narrow dependency
    // lists carry an `eslint-disable-next-line` with the reason.
    files: ['src/ui/**/*.ts', 'src/ui/**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Accessibility lint for the JSX (F8), the static half of the axe-core
    // e2e pass (e2e/a11y.spec.ts). `recommended` at error: every finding was
    // fixed when it landed, so a new one is a regression.
    files: ['src/ui/**/*.tsx'],
    ...jsxA11y.flatConfigs.recommended,
  },
];
