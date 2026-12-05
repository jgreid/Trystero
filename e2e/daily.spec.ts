// The daily Bridge board (`?daily`): reached from the game picker, today's deal
// with the auction open to South; a call survives a reload (so a peek and a
// reload is not a second try); and a day already played opens on its result,
// with the share line, and offers an unscored replay.

import { expect, test } from '@playwright/test';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('the picker opens today\'s board, and a call made there survives a reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('cleared')) {
      window.localStorage.clear();
      window.sessionStorage.setItem('cleared', '1');
    }
  });
  await page.goto('/');
  await page.getByRole('link', { name: /Today's Bridge board/ }).click();
  await expect(page).toHaveURL(/\?daily$/);
  await expect(page.getByText(/Daily board #\d+/)).toBeVisible();
  await expect(page.getByText(/the same for everyone/i)).toBeVisible();

  // Wait for South's turn to call (the dealer may be a bot), then pass.
  const pass = page.getByRole('group', { name: 'Auction call picker' }).getByRole('button', { name: /^Pass$/ });
  await expect(pass).toBeEnabled({ timeout: 30_000 });
  await pass.click();
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('trystero:daily:progress'))).toContain('"pass"');
  const before = await page.evaluate(() => window.localStorage.getItem('trystero:daily:progress'));
  await page.reload();
  await expect(page.getByText(/Daily board #\d+/)).toBeVisible();
  // The revived auction still holds South's pass.
  const after = await page.evaluate(() => window.localStorage.getItem('trystero:daily:progress'));
  expect(JSON.parse(after!).key).toBe(JSON.parse(before!).key);
  expect(after).toContain('"pass"');
});

test('a day already played opens on its result, with the share line and an unscored replay', async ({ page }) => {
  const key = todayKey();
  await page.addInitScript((k) => {
    window.localStorage.setItem(
      'trystero:daily:results',
      JSON.stringify({
        [k]: { key: k, number: 3, contract: '4♥ by S', result: '+1', nsScore: 450, parNs: 420, parContracts: ['4H-NS'], imps: 1 },
      }),
    );
  }, key);
  await page.goto('/?daily');
  const card = page.getByRole('dialog', { name: /Daily board #3 result/ });
  await expect(card).toBeVisible();
  await expect(card.getByText('+1 IMP', { exact: true })).toBeVisible();
  await expect(card.getByText(/4♥ by N-S/)).toBeVisible();
  await expect(card.getByText(/Trystero daily bridge #3: 4♥ by S \+1, \+450 vs par \+420/)).toBeVisible();
  await card.getByRole('button', { name: /play it again/i }).click();
  await expect(page.getByText(/Replay, not scored/i)).toBeVisible();
});
