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
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      // Phone layout (V3_HARDENING_PLAN E1): iPhone 13 metrics, touch and a
      // mobile UA, on Chromium — the one engine CI installs.
      name: 'mobile',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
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
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
