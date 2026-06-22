// Persistence: trystero:v1 in localStorage survives a reload and carries
// the selected game id.
//
// Note: the welcome modal is intentionally re-opened on every mount
// (V3 parity, see App.tsx LocalApp). So "the picker is skipped" is NOT
// the right invariant to test — instead we verify the persistence
// layer's data survives, by reading the localStorage key directly.
//
// Playwright creates a fresh browser context per test, so each `test`
// begins with an empty origin store.

import { expect, test } from '@playwright/test';

test('selected game id persists across reload', async ({ page }) => {
  await page.goto('/');

  // First visit: pick Hearts.
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button', { name: /hearts/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  // Hearts opens in the passing phase (pass picker), not the hand fan.
  await expect(
    page.getByLabel(/Your hand: \d+ cards?/).or(page.getByLabel(/Pass \d+ cards?/)),
  ).toBeVisible({ timeout: 10_000 });

  // Reload. The welcome modal re-opens (V3 parity), but the persistence
  // layer's data should still hold the game id we selected.
  await page.reload();

  const gameId = await page.evaluate(() => {
    const raw = window.localStorage.getItem('trystero:v1');
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw) as { settings?: { gameId?: string } };
      return parsed.settings?.gameId ?? null;
    } catch {
      return null;
    }
  });
  expect(gameId).toBe('hearts');
});

test('localStorage carries the trystero:v1 key after starting a match', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });

  const parsed = await page.evaluate(() => {
    const raw = window.localStorage.getItem('trystero:v1');
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as { settings?: { gameId?: string }; game?: unknown };
    } catch {
      return null;
    }
  });
  expect(parsed).not.toBeNull();
  expect(parsed!.settings?.gameId).toBe('whist');
  // The match snapshot is included once a hand has been dealt.
  expect(parsed!.game).toBeDefined();
});
