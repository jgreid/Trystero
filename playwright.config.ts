import { defineConfig, devices } from '@playwright/test';

// In CI we test the production bundle (`npm run ui:build` runs in the CI
// job before Playwright); locally `npm run test:e2e` does the same via
// `vite preview` so dev-server transforms don't mask prod-only issues. To
// iterate against the dev server, run `npm run dev` in one terminal and
// `npx playwright test` in another (Playwright detects the running server
// at port 5173 via `reuseExistingServer`).
const PORT = process.env.CI ? 4173 : 4173;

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
    },
  ],
  webServer: {
    command: 'npm run ui:preview',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
