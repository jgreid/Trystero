// Shared setup for React Testing Library component tests.
//
// Vitest runs with `globals: false`, so RTL's automatic post-test cleanup —
// which keys off a global `afterEach` — never registers itself. The `ui`
// project in vitest.config.ts lists this module in `setupFiles`, so it runs
// before every UI test file and mounted trees are unmounted between tests,
// keeping the jsdom document clean across cases in a file. Test files do not
// import it themselves.
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});
