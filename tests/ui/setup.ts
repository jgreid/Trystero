// Shared setup for React Testing Library component tests.
//
// Vitest runs with `globals: false`, so RTL's automatic post-test cleanup —
// which keys off a global `afterEach` — never registers itself. UI test files
// import this module for its side effect so mounted trees are unmounted between
// tests, keeping the jsdom document clean across cases in a file.
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});
