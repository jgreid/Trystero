// Persistence: trystero:v1 in localStorage survives a reload.
//
// Asserts the picker is skipped on the second visit (because settings
// + match snapshot are restored), and that the storage key is written.
//
// Playwright creates a fresh browser context per test by default, so no
// explicit storage-clear is needed at the start — each test begins with
// an empty origin store. (Earlier versions of this spec used
// `addInitScript(() => localStorage.clear())`, which runs on every page
// load including the reload below and silently broke the persistence
// assertion. Removed.)

import { expect, test } from '@playwright/test';

test('selected game persists across reload (no picker on second visit)', async ({ page }) => {
  await page.goto('/');

  // First visit: pick Hearts.
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button', { name: /hearts/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });

  // Reload. Welcome modal must NOT auto-open — persistence restored the match.
  await page.reload();
  await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });
  await expect(dialog).not.toBeVisible();
});

test('localStorage carries the trystero:v1 key after starting a match', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });

  const stored = await page.evaluate(() => window.localStorage.getItem('trystero:v1'));
  expect(stored).not.toBeNull();
  // Must be JSON-shaped (the persistence layer guards against parse failures).
  const parsed = JSON.parse(stored!);
  expect(typeof parsed).toBe('object');
});
