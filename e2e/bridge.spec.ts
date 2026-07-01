// Bridge end-to-end: open a contract, reach the exposed dummy, and exercise
// play (the human declarer plays their own hand AND the dummy). Asserts the
// dummy is exposed and that no uncaught page error fires. Stops once the dummy
// has been exposed and a few cards played — playing all 13 tricks works (it was
// verified manually) but is too slow for a per-test CI budget.

import { expect, test } from '@playwright/test';

test('bridge: auction → contract → dummy exposed → declarer plays dummy', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.addInitScript(() => window.localStorage.clear());
  await page.goto('/');

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button', { name: /bridge/i }).first().click();
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(dialog).not.toBeVisible();

  const auction = page.getByRole('group', { name: 'Auction call picker' });
  const open1NT = auction.getByRole('button', { name: /^Bid 1 no-trump$/ });
  const pass = auction.getByRole('button', { name: /^Pass$/ });
  const dummyLabel = page.getByText(/^Dummy ·/);
  const summary = page.getByText(/hand complete|match complete/i);

  let opened = false;
  let sawDummy = false;
  let playClicks = 0;
  let sinceDummy = 0;

  for (let i = 0; i < 300; i++) {
    if (await summary.isVisible().catch(() => false)) break;
    if (!sawDummy && (await dummyLabel.isVisible().catch(() => false))) sawDummy = true;
    if (sawDummy) sinceDummy++;
    // Stop once the dummy is exposed and we've exercised play (the human declarer
    // clicking own + dummy cards), or after an idle window if the human has no
    // card to play right now. Seat 0 is the hand-1 dealer (first caller) and
    // opens 1NT here, so the human is the declarer in the common case and DOES
    // get cards to play (own hand + dummy).
    if (sawDummy && (playClicks >= 4 || sinceDummy > 60)) break;

    if (await auction.isVisible().catch(() => false)) {
      if (!opened && (await open1NT.isEnabled().catch(() => false))) {
        await open1NT.click();
        opened = true;
        continue;
      }
      if (await pass.isEnabled().catch(() => false)) {
        await pass.click();
        continue;
      }
    }

    const legalCard = page.getByRole('button', { name: /^Play / }).first();
    if (await legalCard.isVisible().catch(() => false)) {
      await legalCard.click();
      playClicks++;
      continue;
    }

    await page.waitForTimeout(250);
  }

  expect(sawDummy, 'the dummy should be exposed after the opening lead').toBe(true);
  expect(playClicks, 'play should actually be exercised — at least one card clicked').toBeGreaterThan(0);
  expect(pageErrors, `no uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);
});
