// The daily Bridge board (`?daily`): reached from the game picker, today's deal
// with the auction open to South; a call survives a reload (so a peek and a
// reload is not a second try); and a day already played opens on its result,
// with the share line, and offers an unscored replay. And the post-mortem: on
// a friends board (a canned one: the Worker's own half is tests/worker), a
// friend's name opens their play of the day's deal beside yours, the parting
// said and ringed at both tables, on one screen, and closing it leaves the
// result card as it was.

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
  // The text to paste: the IMPs and the link to this board by its number, and not the contract (it would tell a friend what to bid).
  const share = card.getByText(/Trystero bridge #3: \+1 IMP vs par/);
  await expect(share).toBeVisible();
  await expect(share).toContainText(/Same deal: \S+\?daily&n=3/);
  await expect(share).not.toContainText('4♥');
  await card.getByRole('button', { name: /play it again/i }).click();
  await expect(page.getByText(/Replay, not scored/i)).toBeVisible();
});

test('a friend’s link opens the day it names, unscored, with the same regular on the left as every day', async ({ page }) => {
  // Board #19 is 2026-12-23; the link is opened two days on.
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00'));
  await page.goto('/?daily&n=19');
  await expect(page.getByText(/Wednesday 23 December’s deal, not scored/i)).toBeVisible();
  await expect(page.getByText(/Daily board #19/).first()).toBeVisible();
  // The dailies' villain (names.ts), whatever the day.
  await expect(page.getByText('Vibe').first()).toBeVisible();
  // Nothing of it is kept: not as the day's result, and not as today's board half played.
  const pass = page.getByRole('group', { name: 'Auction call picker' }).getByRole('button', { name: /^Pass$/ });
  await expect(pass).toBeEnabled({ timeout: 30_000 });
  await pass.click();
  await expect(page.getByText('Vibe').first()).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('trystero:daily:progress'))).toBeNull();
  // And the way on to today's board is one link.
  await page.getByRole('link', { name: /today’s board/i }).click();
  await expect(page.getByText(/Today's deal, the same for everyone/i)).toBeVisible();
  await expect(page.getByText(/Daily board #21/).first()).toBeVisible();
  await expect(page.getByText('Vibe').first()).toBeVisible();
});

// Board #19's deal (2026-12-23), played twice by bots: 4♠ by East at both tables, set two on a heart lead and made on a spade.
const DAY = '2026-12-23';
const MINE = 'P1NP2HP2SP3NP4SPPP|4H8H3H7H6DAD2D5D4C5C8C6C6HQH5HKH3D8D9D4D7D4STDQD7CAC2C2HAH9HJD6S9C3CQC2S3S7STSQSTH8STCKDKSJC5S9SASKCJSJH';
const THEIRS = 'P1NP2HP2SP3NP4SPPP|QSKS6S5S6DAD2D8D7STS9S2S7HJHQH5H7D4D3DQDQC6CKCACKH9H2H3H3C8C3S9C9D4STD5DJC5C2C8S8H7CAH6HKDTHJDTCJS4HAS4C';

test('a friend’s play of today’s board opens beside yours, on one screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.setFixedTime(new Date(`${DAY}T15:00:00`));
  await page.addInitScript(
    ([day, mine]) => {
      const ls = window.localStorage;
      // A lobby of the player's own (Settings → Network), so a build without one offers boards too.
      ls.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { lobbyUrl: 'https://board.example' } }));
      ls.setItem('trystero:daily:results', JSON.stringify({ [day!]: { key: day, number: 19, contract: '4♠ by E', result: '−2', nsScore: 200, parNs: -100, parContracts: ['3S-EW'], imps: 3, play: mine } }));
      ls.setItem('trystero:daily:boards', JSON.stringify([{ code: 'ABCDEFGH', name: 'Thursday bridge' }]));
      ls.setItem('trystero:daily:name', 'Jeff');
      ls.setItem('trystero:daily:posted:ABCDEFGH', JSON.stringify([day]));
    },
    [DAY, MINE],
  );
  const row = (name: string, result: string, nsScore: number, imps: number, play: string | undefined, you?: true) => ({ name, imps, against: 'par', nsScore, contract: '4♠ by E', result, ...(play !== undefined ? { play } : {}), ...(you ? { you } : {}) });
  await page.route('**/api/daily/leagues/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        code: 'ABCDEFGH',
        name: 'Thursday bridge',
        day: DAY,
        youPlayed: true,
        played: ['Jeff', 'Riva', 'Alex'],
        waiting: [],
        today: [row('Jeff', '−2', 200, 3, MINE, true), row('Alex', '−2', 200, 3, undefined), row('Riva', '=', -620, -11, THEIRS)],
        weekStart: '2026-12-21',
        week: [],
      }),
    }),
  );
  await page.goto('/?daily');
  const card = page.getByRole('dialog', { name: /Daily board #19 result/ });
  await expect(card.getByRole('region', { name: 'Friends board: Thursday bridge' })).toBeVisible();
  // Alex's browser sent no play: a plain name.
  await expect(card.getByRole('button', { name: /Alex/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'Compare your play with Riva’s' }).click();

  const dialog = page.getByRole('dialog', { name: 'You and Riva: Daily board #19' });
  await expect(dialog.getByText('You gained 13 IMPs on Riva')).toBeVisible();
  await expect(dialog.getByText('Trick 1: you led ♥4 where Riva led ♠Q.')).toBeVisible();
  await expect(dialog.getByText('The auction, the same at both tables')).toBeVisible();
  const yours = dialog.getByRole('region', { name: 'Your table' });
  const theirs = dialog.getByRole('region', { name: 'Riva’s table' });
  await expect(yours.getByText('4♠ by E, 8 tricks')).toBeVisible();
  await expect(theirs.getByText('4♠ by E, 10 tricks')).toBeVisible();
  await expect(yours.locator('[data-parting="card"]')).toHaveText('♥4');
  await expect(theirs.locator('[data-parting="card"]')).toHaveText('♠Q');
  await expect(yours.getByRole('row')).toHaveCount(14);
  // Thirteen tricks at two tables, and nothing to scroll for on a laptop.
  const run = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[role=dialog]')].at(-1) as HTMLElement;
    return Math.max(d.parentElement!.scrollHeight - d.parentElement!.clientHeight, Math.ceil(d.getBoundingClientRect().bottom - innerHeight));
  });
  expect(run).toBeLessThanOrEqual(1);

  await dialog.getByRole('button', { name: 'back to the board' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Compare your play with Riva’s' })).toBeVisible();
});
