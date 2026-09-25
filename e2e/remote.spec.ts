// Remote mode, end-to-end in a real browser against a real server.
//
// The unit suite covers the wire layer, the hook, and the server reducer in
// isolation; this is the one place the whole chain runs together: invite
// fragment → settings → RemoteApp → WebSocket transport (with the Worker's
// `?playerId=` handshake) → InProcessServer + server-side bots → state pushes
// → felt, hand fan, and a played card round-tripping through the server.
//
// The server is bin/e2e-room-server.ts (started by playwright.config.ts): a
// Node stand-in for the Cloudflare Worker with per-test rooms, so a retry
// never collides with a stale seat from a previous attempt.

import { expect, test, type Page } from '@playwright/test';

// Same default as bin/e2e-room-server.ts and playwright.config.ts.
const ROOM_PORT = Number(process.env['E2E_ROOM_PORT'] ?? 8788);

function freshRoom(gameId: string): string {
  const id = `pw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `ws://127.0.0.1:${ROOM_PORT}/match/${gameId}/${id}/ws`;
}

function inviteUrl(wsUrl: string, gameId: string, role?: 'spectator'): string {
  const params = new URLSearchParams({ ws: wsUrl, game: gameId });
  if (role) params.set('role', role);
  return `/#join?${params.toString()}`;
}

async function openFresh(page: Page, url: string): Promise<void> {
  // Every test starts from empty storage: no resumed local match, no stale
  // remote settings, and a fresh per-tab playerId.
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.goto(url);
}

test('an invite link seats the browser at a bot-filled table and a card round-trips', async ({ page }) => {
  const ws = freshRoom('whist');
  await openFresh(page, inviteUrl(ws, 'whist'));

  // The fragment switched us into remote mode and was stripped from the bar.
  await expect(page.getByRole('heading', { name: /trystero · remote/i })).toBeVisible({
    timeout: 10_000,
  });
  await expect.poll(() => page.url()).not.toContain('#join');

  // Handshake done (status pill), and the table dealt: three server-side
  // bots were waiting, so our join filled the fourth seat.
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 10_000 });

  // The bots ahead of us act instantly; once it is our turn a legal card is a
  // button. Play it.
  const card = page.getByRole('button', { name: /^Play / }).first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.click();

  // The server accepted the move (our fan shrank) and the remaining bots
  // finished the trick: the felt's counter shows trick 1 resolved (held) or
  // trick 2 open (hold over).
  await expect(page.getByLabel(/Your hand: 12 cards/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/trick [12] \/ 13/)).toBeVisible({ timeout: 10_000 });
});

test('a spectator link watches the table without a seat', async ({ browser }) => {
  const ws = freshRoom('whist');

  // The spectator arrives first: three bots are seated, nobody has dealt.
  const watcherContext = await browser.newContext();
  const watcher = await watcherContext.newPage();
  await openFresh(watcher, inviteUrl(ws, 'whist', 'spectator'));
  await expect(watcher.getByRole('heading', { name: /trystero · remote/i })).toBeVisible({
    timeout: 10_000,
  });
  await expect(watcher.getByText(/^Spectating — waiting/)).toBeVisible({ timeout: 10_000 });

  // A player takes the last seat in another browser context; the deal
  // reaches the spectator as a public view: the felt, no hand fan.
  const playerContext = await browser.newContext();
  const player = await playerContext.newPage();
  await openFresh(player, inviteUrl(ws, 'whist'));
  await expect(player.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 10_000 });

  await expect(watcher.getByText(/trick \d+ \/ 13/)).toBeVisible({ timeout: 10_000 });
  await expect(watcher.getByLabel(/Your hand: \d+ cards/)).toHaveCount(0);
  await expect(watcher.getByRole('button', { name: /^Play / })).toHaveCount(0);

  await playerContext.close();
  await watcherContext.close();
});
