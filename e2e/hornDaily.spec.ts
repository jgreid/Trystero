// The daily dispatch (`?daily=horn`): reached from the game picker, today's lot
// of The Muted Horn with the briefing open; an order taken survives a reload
// (so a peek and a reload is not a free try); a failed try is counted across a
// reload; and a day already settled opens on its result, with the share line,
// and offers an unscored replay.

import { expect, test, type Page } from '@playwright/test';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const progress = (page: Page) => page.evaluate(() => window.localStorage.getItem('trystero:dispatch:progress'));

test('the picker opens today\'s lot, and an order taken there survives a reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('cleared')) {
      window.localStorage.clear();
      window.sessionStorage.setItem('cleared', '1');
    }
  });
  await page.goto('/');
  await page.getByRole('link', { name: /Today's.*lot/ }).click();
  await expect(page).toHaveURL(/\?daily=horn$/);
  await expect(page.getByText(/Daily dispatch #\d+/)).toBeVisible();
  await expect(page.getByText(/the same deal for everyone today · try 1 of 3/i)).toBeVisible();

  // Wait for your turn to claim (the Postmaster may be a bot), then take the first order offered.
  // On a lot that deals its letters blind there is nothing to take: the briefing goes straight to postcards.
  const take = page.getByRole('button', { name: /^Take (?!back)/ }).first();
  const keep = page.getByRole('button', { name: /Keep it for later/ });
  await expect(take.or(keep).first()).toBeVisible({ timeout: 30_000 });
  if (await take.isVisible()) {
    await take.click();
    await expect.poll(() => progress(page)).toContain('"owner":0');
  } else {
    await keep.click();
    await expect.poll(async () => JSON.parse((await progress(page)) ?? '{}').snap?.hand?.phase?.kind).toBe('playing');
  }
  const before = JSON.parse((await progress(page))!);
  await page.reload();
  await expect(page.getByText(/Daily dispatch #\d+/)).toBeVisible();
  const after = JSON.parse((await progress(page))!);
  expect(after.key).toBe(before.key);
  expect(after.failed).toBe(0);
  // The revived hand still holds what was decided: the orders are as they were claimed.
  expect(JSON.stringify(after.snap.hand.coop.tasks.filter((t: { owner: number | null }) => t.owner === 0))).toBe(
    JSON.stringify(before.snap.hand.coop.tasks.filter((t: { owner: number | null }) => t.owner === 0)),
  );
});

test('a failed try is counted: the day opens on the next one', async ({ page }) => {
  const key = todayKey();
  await page.addInitScript((k) => {
    window.localStorage.setItem('trystero:dispatch:progress', JSON.stringify({ key: k, failed: 2 }));
  }, key);
  await page.goto('/?daily=horn');
  await expect(page.getByText(/try 3 of 3/i)).toBeVisible();
});

test('a day already settled opens on its result, with the share line and an unscored replay', async ({ page }) => {
  const key = todayKey();
  await page.addInitScript((k) => {
    window.localStorage.setItem(
      'trystero:dispatch:results',
      JSON.stringify({ [k]: { key: k, number: 3, lot: 17, lotName: 'The quota', delivered: 2, ordersMet: 3, orders: 3 } }),
    );
  }, key);
  await page.goto('/?daily=horn');
  const card = page.getByRole('dialog', { name: /Daily dispatch #3 result/ });
  await expect(card).toBeVisible();
  await expect(card.getByText('Delivered at the second try', { exact: true })).toBeVisible();
  await expect(card.getByText(/Trystero daily dispatch #3, lot 17 “The quota”: ✗✉· delivered at the second try/)).toBeVisible();
  await card.getByRole('button', { name: /play it again/i }).click();
  await expect(page.getByText(/Replay, not scored/i)).toBeVisible();
});
