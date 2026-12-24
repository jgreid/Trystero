// Persistence: trystero:v1 in localStorage survives a reload and carries
// the selected game id.
//
// Note: the welcome modal re-opens on mount unless a match with progress
// resumes (E11, see App.tsx LocalApp), so whether it shows after the reload
// depends on how far the bots got — instead we verify the persistence
// layer's data survives, by reading the localStorage key directly.
//
// Playwright creates a fresh browser context per test, so each `test`
// begins with an empty origin store.

import { expect, test } from '@playwright/test';
import { openBackRoom } from './backRoom.js';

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

  // Reload. The persistence layer's data should still hold the game id we
  // selected.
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

  await openBackRoom(page);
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

// Save and restore (data/backup.ts, Settings → Save): a match in play is
// saved as a file, and the file brings the match back in a browser that has
// never seen the site (a second context: a new phone).
test('progress saved as a file comes back in a browser that has never seen the site', async ({ page, browser }) => {
  await page.goto('/');
  await openBackRoom(page);
  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });

  await page.getByRole('button', { name: /settings/i }).first().click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'save', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await settings.getByRole('button', { name: 'Save a file' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^trystero-progress-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();

  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await other.goto('/');
    // A first visit: a match of another game, then Settings.
    await other.getByRole('button', { name: /hearts/i }).first().click();
    await other.getByRole('button', { name: /^begin$/i }).click();
    await other.getByRole('button', { name: /settings/i }).first().click();
    const opened = other.getByRole('dialog', { name: 'Settings' });
    await opened.getByRole('button', { name: 'save', exact: true }).click();
    await opened.getByLabel('A save file').setInputFiles(file);
    await expect(opened.getByRole('group', { name: 'Restore this save' })).toContainText('a match of Whist in progress');
    await opened.getByRole('button', { name: 'Restore it' }).click();
    // The page reloads into the restored match: Whist's table, not Hearts' pass.
    await expect(other.getByLabel(/Your hand: \d+ cards?/)).toBeVisible({ timeout: 10_000 });
    const restored = await other.evaluate(
      () => JSON.parse(window.localStorage.getItem('trystero:v1') ?? '{}') as { settings?: { gameId?: string }; game?: { match?: { defId?: string } } },
    );
    expect(restored.settings?.gameId).toBe('whist');
    expect(restored.game?.match?.defId).toBe('whist');
  } finally {
    await context.close();
  }
});
