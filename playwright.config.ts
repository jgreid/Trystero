import { defineConfig, devices } from '@playwright/test';

// In CI we test the production bundle (`npm run ui:build` runs in the CI
// job before Playwright); locally `npm run test:e2e` does the same via
// `vite preview` so dev-server transforms don't mask prod-only issues. To
// iterate against the dev server, run `npm run dev` in one terminal and
// `npx playwright test` in another (Playwright detects the running server
// at port 5173 via `reuseExistingServer`).
const PORT = 4173;
// bin/e2e-room-server.ts (remote-mode spec) — it and e2e/remote.spec.ts read
// the same E2E_ROOM_PORT override, so one env var moves all three.
const ROOM_PORT = Number(process.env.E2E_ROOM_PORT ?? 8788);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // A test that passes only on a retry fails the run (F5): a flake is a bug
  // to fix, not a pass. Retries still run, so the report shows both attempts.
  failOnFlakyTests: !!process.env.CI,
  // Serial in CI; locally Playwright's default (half the cores).
  ...(process.env.CI ? { workers: 1 } : {}),
  // CI keeps an HTML report too: ci.yml uploads playwright-report/ on failure.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // The service worker (src/ui/sw.js) would otherwise install in every test's fresh
    // context and fetch the whole bundle each time. e2e/offline.spec.ts turns it on for itself.
    serviceWorkers: 'block',
  },
  // Three engines (5.0 plan, 4.6 "solid ground"). The desktop specs run on
  // each; e2e/mobile.spec.ts runs at iPhone 13 metrics on Chromium and on
  // WebKit, which is as near to iPhone Safari as a Linux runner gets (the same
  // engine, not the same browser: docs/TESTING.md still asks for a real phone).
  // CI runs one job per engine (`--project`), so a Safari-only failure is named
  // as one. Locally `npm run test:e2e` runs them all; `-- --project=chromium
  // --project=mobile` is the quick pass.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      // Phone layout (V3_HARDENING_PLAN E1): iPhone 13 metrics, touch and a
      // mobile UA, on Chromium.
      name: 'mobile',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
      testMatch: /mobile\.spec\.ts/,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      // The same phone on its own engine.
      name: 'mobile-safari',
      use: { ...devices['iPhone 13'] },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
  webServer: [
    {
      command: 'npm run ui:preview',
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Multi-room WebSocket server for e2e/remote.spec.ts — the Node
      // stand-in for the Cloudflare Worker (same URL contract, per-test
      // rooms pre-filled with bots). See bin/e2e-room-server.ts.
      command: 'npx tsx bin/e2e-room-server.ts',
      url: `http://127.0.0.1:${ROOM_PORT}/healthz`,
      // Always a fresh one: a room server left running from another checkout
      // (or before an edit to bin/ or src/server/) would test stale code.
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
