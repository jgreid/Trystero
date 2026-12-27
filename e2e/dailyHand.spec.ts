// The daily hand (`?daily=hearts`, `?daily=spades`): reached from the game's
// own opening page ("Today's hand"); a bid made there survives a reload (so a look and a
// reload is not a second go); a day already played opens on its result, with
// every table's score in a row and an unscored replay; and a hand played to
// its end is scored against the field, which the other-table worker plays.

import { expect, test, type Page } from '@playwright/test';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const progress = (page: Page) => page.evaluate(() => window.localStorage.getItem('trystero:daily-spades:progress'));

test('the Spades page opens today\'s Spades hand, and a bid made there survives a reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('cleared')) {
      window.localStorage.clear();
      window.sessionStorage.setItem('cleared', '1');
    }
  });
  await page.goto('/');
  await page.getByRole('dialog').getByRole('button', { name: /^Spades/ }).click();
  await page.getByRole('link', { name: /Today's Spades hand/ }).click();
  await expect(page).toHaveURL(/\?daily=spades$/);
  await expect(page.getByText(/Daily Spades #\d+/)).toBeVisible();
  await expect(page.getByText(/the same for everyone/i)).toBeVisible();

  // Wait for South's turn to bid (the dealer may be a bot), then bid three. A touch screen asks twice.
  const bid = page.getByRole('button', { name: 'Bid 3', exact: true });
  await expect(bid).toBeEnabled({ timeout: 30_000 });
  await bid.click();
  if ((await progress(page))?.includes('"bids":[3') !== true && (await bid.isVisible())) await bid.click().catch(() => {});
  await expect.poll(() => progress(page)).toContain('"bids":[3');
  const before = JSON.parse((await progress(page))!);
  await page.reload();
  await expect(page.getByText(/Daily Spades #\d+/)).toBeVisible();
  const after = JSON.parse((await progress(page))!);
  expect(after.key).toBe(before.key);
  expect(after.snap.hand.bids[0]).toBe(3);
});

test('a day already played opens on its result, with the field in a row and an unscored replay', async ({ page }) => {
  const key = todayKey();
  await page.addInitScript((k) => {
    window.localStorage.setItem(
      'trystero:daily-hearts:results',
      JSON.stringify({ [k]: { key: k, number: 3, score: 6, beaten: 5, tied: 0, field: [3, 4, 5, 9, 10, 11, 25, 26] } }),
    );
  }, key);
  await page.goto('/?daily=hearts');
  const card = page.getByRole('dialog', { name: /Daily Hearts #3 result/ });
  await expect(card).toBeVisible();
  await expect(card.getByText('Beat 5 of 8 tables', { exact: true })).toBeVisible();
  await expect(card.getByText('You took 6 points', { exact: true })).toBeVisible();
  // Nine scores in the row: the eight tables' and the player's own, marked.
  await expect(card.getByRole('listitem')).toHaveCount(9);
  await expect(card.getByRole('listitem').filter({ hasText: 'you' })).toHaveText(/you\s*6/i);
  await card.getByRole('button', { name: /play again/i }).click();
  await expect(page.getByText(/Replay, not scored/i)).toBeVisible();
});

test('a Spades hand played to the end is scored against eight tables', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?daily=spades');
  const card = page.getByRole('dialog', { name: /Daily Spades #\d+ result/ });
  const bid = page.getByRole('button', { name: 'Bid 3', exact: true });
  const cards = page.locator('[role=button][aria-label^="Play "]:not([aria-disabled="true"]), button[aria-label^="Play "]:not([disabled])');
  const deadline = Date.now() + 200_000;
  while (!(await card.isVisible()) && Date.now() < deadline) {
    // Whatever is offered: the bid, else the first card that may be played (twice on a touch screen: raise it, then play it).
    if (await bid.isVisible()) await bid.click({ timeout: 1_000 }).catch(() => {});
    else if ((await cards.count()) > 0) await cards.first().click({ timeout: 1_000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  await expect(card).toBeVisible();
  await expect(card.getByText(/^(Beat (\d|all 8)( of 8)? tables|Level with all 8 tables)$/)).toBeVisible();
  await expect(card.getByText(/^Your side bid \d+ and took \d+: /)).toBeVisible();
  await expect(card.getByRole('listitem')).toHaveCount(9);
  // The day is kept: its result, and no hand in progress.
  const stored = await page.evaluate(() => [window.localStorage.getItem('trystero:daily-spades:results'), window.localStorage.getItem('trystero:daily-spades:progress')]);
  expect(JSON.parse(stored[0]!)[todayKey()].field).toHaveLength(8);
  expect(stored[1]).toBeNull();
});
