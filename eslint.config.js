// ESLint flat config (ESLint 9+). Replaces .eslintrc.cjs which doesn't
// load under ESLint 9. See https://eslint.org/docs/latest/use/configure/migration-guide
//
// Uses the @typescript-eslint plugin in v8 flat-config form. We don't pull in
// the meta-package `typescript-eslint` to keep the dependency surface small;
// configs.recommended is exposed off the plugin directly.

import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'artifact/**', 'coverage/**'],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
      globals: {
        // Engine: Node + tsx run-time. UI: browser (handled per-block below).
        console: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        // Universal (Node 18+, browsers, workers) — used by the wire codec,
        // URL helpers (invite links, lobby client), and the lobby fetch.
        TextEncoder: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
      },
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
    // Worker tests drive the Durable Object class under a fake runtime: the
    // fetch-API globals Node provides plus the Workers types they stand in for.
    files: ['tests/worker/**/*.ts'],
    languageOptions: {
      globals: {
        Headers: 'readonly',
        Request: 'readonly',
        DurableObjectState: 'readonly',
        WebSocket: 'readonly',
        structuredClone: 'readonly',
        globalThis: 'readonly',
        crypto: 'readonly',
      },
    },
  },
  {
    // UI code runs in the browser; window/document/HTMLElement live here.
    files: ['src/ui/**/*.ts', 'src/ui/**/*.tsx', 'tests/handoff.test.ts', 'tests/persistence.test.ts', 'tests/replay.test.ts', 'tests/tournament.test.ts', 'tests/botTrajectory.test.ts', 'tests/ui/**/*.ts', 'tests/ui/**/*.tsx'],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        HTMLElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLInputElement: 'readonly',
        KeyboardEvent: 'readonly',
        MessageEvent: 'readonly',
        structuredClone: 'readonly',
        Worker: 'readonly',
        MouseEvent: 'readonly',
        Storage: 'readonly',
        Navigator: 'readonly',
        Document: 'readonly',
        globalThis: 'readonly',
        WebSocket: 'readonly',
        navigator: 'readonly',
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
];
