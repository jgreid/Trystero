// Solo play with no network (src/ui/sw.js, data/offline.ts): after one visit
// the service worker holds the page and every file of the bundle, so with the
// network off a reload opens the site, a game starts, cards can be played,
// and a dialog whose chunk was never fetched while online still opens.
//
// Every other spec blocks service workers (playwright.config.ts); this one
// lets its own in.

import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('after one visit the site opens and plays with the network off', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  // Installed (every file fetched), active, and in charge of this page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  const kept = await page.evaluate(async () => (await (await caches.open('trystero-assets')).keys()).length);
  expect(kept).toBeGreaterThan(50);

  await context.setOffline(true);
  await page.reload();

  await page.getByRole('button', { name: /whist/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  const hand = page.getByLabel(/Your hand: \d+ cards?/);
  await expect(hand).toBeVisible({ timeout: 10_000 });
  // The bots play (their worker and its chunks come from the cache) until it is your turn, and your card goes down.
  const card = hand.getByRole('button').and(page.locator(':not([disabled]):not([aria-disabled="true"])')).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(page.getByLabel(/Your hand: 12 cards/)).toBeVisible({ timeout: 10_000 });

  // A lazy chunk this visit never fetched: Settings, and its Save tab.
  await page.getByRole('button', { name: /settings/i }).first().click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'save', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Save a file' })).toBeVisible();
});
