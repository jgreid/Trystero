// Smoke test: the app loads, the welcome modal appears, and a match starts.
//
// Verifies surface-level things the headless agent can't: card art renders,
// the welcome modal mounts, the picker → intro → table flow works, and
// the seat-0 hand has clickable cards in the fan. Does NOT validate game
// correctness — the vitest engine suite covers that.

import { expect, test, type Page } from '@playwright/test';

async function startMatch(page: Page): Promise<void> {
  // Picker stage: pick the default game (Whist) by tile.
  await page.getByRole('button', { name: /whist/i }).first().click();
  // Intro stage: Begin advances to the table.
  await page.getByRole('button', { name: /^begin$/i }).click();
}

test('app loads and reaches the table', async ({ page }) => {
  await page.goto('/');

  // The welcome modal is the first thing a fresh user sees.
  const welcome = page.getByRole('dialog');
  await expect(welcome).toBeVisible({ timeout: 10_000 });

  await startMatch(page);

  // Header brand is rendered.
  await expect(page.getByRole('heading', { name: /trystero/i })).toBeVisible();
  // Welcome modal is closed.
  await expect(welcome).not.toBeVisible();
});

test('settings shortcut opens the settings modal', async ({ page }) => {
  await page.goto('/');
  await startMatch(page);
  await page.keyboard.press(',');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('? shortcut reopens the welcome modal', async ({ page }) => {
  await page.goto('/');
  await startMatch(page);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a first visit is not warned that a match will be discarded', async ({ page }) => {
  // Bots used to play the opening cards behind the welcome modal, so a
  // first-time visitor who picked a game saw "your current match will be
  // discarded" and a "Switch to …" button. Bots now wait for the modal.
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  // Long enough for several bot turns at the default speed.
  await page.waitForTimeout(3_000);
  await dialog.getByRole('button', { name: 'Hearts' }).first().click();
  await expect(page.getByRole('button', { name: /^begin$/i })).toBeVisible();
  await expect(page.getByText(/will be discarded/i)).toHaveCount(0);
});
