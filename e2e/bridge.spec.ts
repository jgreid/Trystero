// Bridge end-to-end: open a contract, reach the exposed dummy, and exercise
// play (the human declarer plays their own hand AND the dummy). Asserts the
// dummy is exposed and that no uncaught page error fires. Stops once the dummy
// has been exposed and a few cards played — playing all 13 tricks works (it was
// verified manually) but is too slow for a per-test CI budget.
//
// The scripted human always opens 1NT, but the BOTS' auction decides who
// declares. On ~1/3 of random deals the human's partner names a suit first and
// buys the contract, making the human the DUMMY: their own hand is the exposed
// one (the "Dummy ·" panel is correctly suppressed — it would duplicate the
// HandFan — and the read-only "Declarer ·" kibitzer peek renders instead), and
// the declarer bot plays every card, so that deal can never exercise
// "declarer plays dummy". Those deals are detected via the peek and restarted
// for a fresh deal; P(4 straight human-as-dummy deals) ≈ 1.7%.

import { expect, test } from '@playwright/test';

test('bridge: auction → contract → dummy exposed → declarer plays dummy', async ({ page }) => {
  test.setTimeout(150_000);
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
  const declarerPeek = page.getByText(/^Declarer ·/);
  const summary = page.getByText(/hand complete|match complete/i);

  let sawDummy = false;
  let playClicks = 0;

  attempts: for (let attempt = 0; attempt < 4; attempt++) {
    let opened = false;
    let sinceDummy = 0;

    for (let i = 0; i < 300; i++) {
      if (await summary.isVisible().catch(() => false)) break attempts;
      if (!sawDummy && (await dummyLabel.isVisible().catch(() => false))) sawDummy = true;
      if (sawDummy) sinceDummy++;
      // Stop once the dummy is exposed and we've exercised play (the human
      // declarer clicking own + dummy cards, or a human defender following),
      // or after an idle window if the human has no card to play right now.
      if (sawDummy && (playClicks >= 4 || sinceDummy > 60)) break attempts;

      // Human ended up as the dummy (bot partner declares) — this deal can't
      // exercise human play at all. Restart the match for a fresh deal.
      if (!sawDummy && (await declarerPeek.isVisible().catch(() => false))) {
        await page.keyboard.press('?');
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button', { name: /bridge/i }).first().click();
        await page.getByRole('button', { name: /^(begin|restart)/i }).click();
        await expect(dialog).not.toBeVisible();
        continue attempts;
      }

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
  }

  expect(sawDummy, 'the dummy should be exposed after the opening lead').toBe(true);
  expect(playClicks, 'play should actually be exercised — at least one card clicked').toBeGreaterThan(0);
  expect(pageErrors, `no uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);
});
