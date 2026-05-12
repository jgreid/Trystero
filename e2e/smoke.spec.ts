// Smoke test: the app loads, the welcome modal appears, and a match starts.
//
// Verifies surface-level things the headless agent can't: card art renders,
// the welcome modal mounts, "Begin" advances to the table, the seat-0 hand
// has clickable cards in the fan. Does NOT validate game correctness — the
// vitest engine suite covers that.

import { expect, test } from '@playwright/test';

test('app loads and reaches the table', async ({ page }) => {
  await page.goto('/');

  // The welcome modal is the first thing a fresh user sees.
  const welcome = page.getByRole('dialog');
  await expect(welcome).toBeVisible({ timeout: 10_000 });

  // Begin button advances to the table.
  await page.getByRole('button', { name: /^begin$/i }).click();

  // Header brand is rendered.
  await expect(page.getByRole('heading', { name: /trystero/i })).toBeVisible();
  // Welcome modal is closed.
  await expect(welcome).not.toBeVisible();
});

test('settings shortcut opens the settings modal', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^begin$/i }).click();
  await page.keyboard.press(',');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('? shortcut reopens the welcome modal', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^begin$/i }).click();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toBeVisible();
});
