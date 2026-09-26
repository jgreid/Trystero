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
  // remote settings, and a fresh per-tab playerId. Once per tab: a reload
  // (F1) must find what the first load saved.
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem('pw-fresh') !== null) return;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('pw-fresh', '1');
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

// ─── Reconnects (V3_HARDENING_PLAN F1) ─────────────────────────────────────
// Each case waits for our turn first: the table is then frozen until we
// play (the bots only act on theirs), so "the same hand" is well-defined.

/** Take a seat at a fresh bot-filled table and wait until it is our turn. */
async function seatedOnTurn(page: Page, gameId = 'whist'): Promise<{ ws: string; roomId: string }> {
  const ws = freshRoom(gameId);
  await openFresh(page, inviteUrl(ws, gameId));
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 10_000 });
  return { ws, roomId: ws.split('/').at(-2)! };
}

/** What the viewer holds, as the fan renders it (rank + suit glyphs, in order). */
const handText = (page: Page) => page.getByLabel(/^Your hand: \d+ cards?$/).innerText();

test('offline mid-hand: the banner says so, and coming back resumes the same hand', async ({ page, context }) => {
  await seatedOnTurn(page);
  const before = await handText(page);
  await context.setOffline(true);
  await expect(page.getByText(/Reconnecting…|Connecting…|Connection lost/)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Reconnecting…|Connecting…|Connection lost/)).toHaveCount(0);
  expect(await handText(page)).toBe(before);
  // And the seat is still ours to play.
  await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 10_000 });
});

test('a reload mid-match keeps the seat and the cards', async ({ page }) => {
  await seatedOnTurn(page);
  const before = await handText(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: /trystero · remote/i })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  expect(await handText(page)).toBe(before);
  await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 10_000 });
});

test('a server restart mid-hand: the browser reconnects to the restored room, same hand, and play goes on', async ({ page }) => {
  const { roomId } = await seatedOnTurn(page);
  const before = await handText(page);
  const restart = await page.request.post(`http://127.0.0.1:${ROOM_PORT}/__restart?game=whist&room=${roomId}`);
  expect(restart.status()).toBe(204);
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 20_000 });
  expect(await handText(page)).toBe(before);
  // The restored room plays on: our card goes through, the bots answer.
  const cards = await page.getByLabel(/^Your hand: \d+ cards?$/).getAttribute('aria-label');
  const count = Number(/(\d+) cards?/.exec(cards ?? '')![1]);
  await page.getByRole('button', { name: /^Play / }).first().click();
  await expect(page.getByLabel(new RegExp(`^Your hand: ${count - 1} cards?$`))).toBeVisible({ timeout: 10_000 });
});
