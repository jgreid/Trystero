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

// No media query matches in a component test: a component renders its narrow
// (phone) layout, the one `useMediaQuery` gives where the platform has no
// `matchMedia`. jsdom had none until 31.2, which answers for a 1024 × 768
// window, so the same tests rendered a wide table's layout after a minor
// version bump (the pass picker lays its cards out in place of "3 of 3
// chosen"). Pinned here so the layout under test does not depend on the
// jsdom version; a test that wants a wide layout stubs `matchMedia` itself.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}
