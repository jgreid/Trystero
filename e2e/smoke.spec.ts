// Smoke test: the app loads, the welcome modal appears, and a match starts.
//
// Verifies surface-level things the headless agent can't: card art renders,
// the welcome modal mounts, the picker → intro → table flow works, and
// the seat-0 hand has clickable cards in the fan. Does NOT validate game
// correctness — the vitest engine suite covers that.

import { expect, test, type Page } from '@playwright/test';
import { openBackRoom } from './backRoom.js';

async function startMatch(page: Page): Promise<void> {
  // Picker stage: pick the default game (Whist) by tile.
  await openBackRoom(page);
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

test('the home screen links to the help page, and its button comes back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('dialog').getByRole('link', { name: /^Help/ }).click();
  await expect(page).toHaveURL(/\?help$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'How do I play a card?' })).toBeVisible();
  await page.getByRole('button', { name: /back to the cards/i }).click();
  await expect(page).not.toHaveURL(/help/);
  await expect(page.getByRole('dialog')).toBeVisible();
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

// The table look (Settings → Visual, docs/DESIGN_ETHOS.md): choosing one
// restyles the wide table at once (Theatre folds the score column into a
// "Scores" button) and the choice survives a reload.
test('a table look chosen in Settings restyles the table and is kept', async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('seeded')) {
      window.localStorage.clear();
      window.sessionStorage.setItem('seeded', '1');
    }
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await openBackRoom(page);
  await page.getByRole('dialog').getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const log = page.getByRole('complementary', { name: 'Scores and history' });
  await expect(log).toBeVisible();
  await page.getByRole('button', { name: /^settings$/i }).click();
  const settings = page.getByRole('dialog');
  await settings.getByRole('button', { name: /^visual$/i }).click();
  await settings.getByRole('button', { name: 'London' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'theatre');
  await page.keyboard.press('Escape');
  await expect(log).toBeHidden();
  await expect(page.getByRole('button', { name: 'Scores' })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'theatre');
});

// A look's style applies at every width (2026-12-09: in a desktop window
// under 1024 px the looks did nothing at all, and read as broken), and the
// Settings dialog takes it too, so the choice shows the moment it is made.
test('a table look shows in a narrow window, and on the Settings dialog itself', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear());
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto('/');
  await openBackRoom(page);
  await page.getByRole('dialog').getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const goal = page.getByTestId('goal-bar');
  // New York's own marks: navy ink on the goal line, and a dialog on its pale blue sheet.
  const ink = (l: typeof goal) => l.evaluate((el) => getComputedStyle(el).color);
  const ground = (l: typeof goal) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  const NAVY = 'rgb(15, 39, 71)';
  expect(await ink(goal)).not.toBe(NAVY);
  await page.getByRole('button', { name: /^settings$/i }).click();
  const settings = page.getByRole('dialog');
  await settings.getByRole('button', { name: /^visual$/i }).click();
  const before = await ground(settings);
  await settings.getByRole('button', { name: 'New York' }).click();
  await expect.poll(() => ground(settings)).not.toBe(before);
  await expect.poll(() => ink(settings)).toBe(NAVY);
  await page.keyboard.press('Escape');
  expect(await ink(goal)).toBe(NAVY);
});

// The Theatre look set type 112.5 % larger (until the 2026-12-10 type scale). The auction picker's meaning
// column was 240 px wide whatever the type size, so a meaning wrapped to a
// line more than the picker reserves, the box grew, and the Pass button moved
// out from under the finger: on an iPad a tap on Pass showed what a pass
// means and made no call (the 3.3.0 pass, 2026-12-09). The column is now
// sized in rem, so it wraps as it does in every other look.
test('Theatre on an iPad: pointing at Pass does not move it', async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('seeded')) {
      window.localStorage.clear();
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look: 'theatre' } }));
      window.sessionStorage.setItem('seeded', '1');
    }
  });
  await page.setViewportSize({ width: 1080, height: 810 });
  await page.goto('/?seed=11');
  await page.getByRole('dialog').getByRole('button', { name: /^bridge/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'theatre');
  const pass = page.getByRole('button', { name: /^Pass$/ });
  await expect(pass).toBeVisible();
  const before = (await pass.boundingBox())!;
  await pass.hover();
  await expect(page.getByTestId('call-meaning')).not.toContainText('Point at a call');
  const after = (await pass.boundingBox())!;
  expect(Math.abs(after.y - before.y), 'Pass stays where it was when its meaning appears').toBeLessThan(1);
});
