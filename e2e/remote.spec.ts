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
  // A seat invite opens the join card first (who invited you, your name).
  if (url.includes('#join') && !url.includes('role=spectator')) {
    await page.getByRole('button', { name: 'join the table' }).click({ timeout: 10_000 });
  }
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

test('a game for three seats the browser with two bots: Skat deals ten cards and asks for a bid', async ({ page }) => {
  // The room server fills every seat but one, whatever the table's size (it
  // once seated three bots at a table for three, and the browser found it full).
  const ws = freshRoom('skat');
  await openFresh(page, inviteUrl(ws, 'skat'));
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/Your hand: 10 cards/)).toBeVisible({ timeout: 10_000 });
  // Every seat is asked at least once in Skat's bidding: the bots call at once, so the turn reaches the browser.
  await expect(page.getByRole('button', { name: /^Pass$/ })).toBeVisible({ timeout: 10_000 });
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

  // Seat names (R23): the player sets a name in Settings → Network; the
  // handshake goes out again with it and the watcher's seat panel reads it.
  await player.getByRole('button', { name: /settings/i }).first().click();
  const dialog = player.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: /^network$/i }).click();
  await dialog.getByLabel('Your name').fill('Ada');
  await player.keyboard.press('Escape');
  await expect(watcher.getByText('Ada').first()).toBeVisible({ timeout: 10_000 });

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
  // "live" alone does not say the page is on the restored room: it still
  // reads so until the page learns of the close, and a card clicked as the
  // table dims for the reconnect is refused, as it should be. The page's
  // second socket says it has been through the restart.
  const secondSocket = page.waitForEvent('websocket', { timeout: 20_000 });
  const restart = await page.request.post(`http://127.0.0.1:${ROOM_PORT}/__restart?game=whist&room=${roomId}`);
  expect(restart.status()).toBe(204);
  await secondSocket;
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 20_000 });
  expect(await handText(page)).toBe(before);
  // The restored room plays on: our card goes through, the bots answer.
  const cards = await page.getByLabel(/^Your hand: \d+ cards?$/).getAttribute('aria-label');
  const count = Number(/(\d+) cards?/.exec(cards ?? '')![1]);
  await page.getByRole('button', { name: /^Play / }).first().click();
  await expect(page.getByLabel(new RegExp(`^Your hand: ${count - 1} cards?$`))).toBeVisible({ timeout: 10_000 });
});

test('a card played before the browser learns of the restart is played after the reconnect', async ({ page }) => {
  // Safari can take seconds to report a socket the server closed; the table
  // still reads "live" and the card goes into a dead socket. Every engine
  // gets that delay here: the close reaches the page 1.5 s late, and what the
  // page sends meanwhile goes nowhere.
  await page.routeWebSocket(new RegExp(`:${ROOM_PORT}/`), (ws) => {
    const server = ws.connectToServer();
    let dead = false;
    ws.onMessage((m) => {
      if (!dead) server.send(m);
    });
    server.onClose((code, reason) => {
      dead = true;
      setTimeout(() => void ws.close({ ...(code !== undefined && { code }), ...(reason !== undefined && { reason }) }), 1500);
    });
  });
  const { roomId } = await seatedOnTurn(page);
  const cards = await page.getByLabel(/^Your hand: \d+ cards?$/).getAttribute('aria-label');
  const count = Number(/(\d+) cards?/.exec(cards ?? '')![1]);
  const restart = await page.request.post(`http://127.0.0.1:${ROOM_PORT}/__restart?game=whist&room=${roomId}`);
  expect(restart.status()).toBe(204);
  await page.getByRole('button', { name: /^Play / }).first().click();
  await expect(page.getByLabel(new RegExp(`^Your hand: ${count - 1} cards?$`))).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^live$/)).toBeVisible();
});

// ─── People, not Chromium (V3_RELEASE_READINESS §5.4) ──────────────────────

test('the same invite in a second tab takes the seat over; the first tab stops and says so, and can take it back (R1)', async ({ page, context }) => {
  const { ws } = await seatedOnTurn(page);
  const before = await handText(page);

  // A second tab of the same browser: same room, same per-room identity
  // (localStorage), so the server supersedes the first socket with 4000.
  // Not `openFresh`: that clears storage on a first visit per tab, which
  // would mint a stranger who bounces off the full table.
  const second = await context.newPage();
  await second.goto(inviteUrl(ws, 'whist'));
  await expect(second.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  expect(await handText(second)).toBe(before);

  // The first tab is told, offers to take over, and does not fight back:
  // the second tab stays live across the old 250 ms supersede cadence.
  await expect(page.getByText(/open in another tab or app on this device/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /take over here/i })).toBeVisible();
  await second.waitForTimeout(3_000);
  await expect(second.getByText(/^live$/)).toBeVisible();
  await expect(page.getByText(/open in another tab or app on this device/)).toBeVisible();

  // Taking the seat back is deliberate, and it works: the same hand, and the
  // second tab is the one told now.
  await page.getByRole('button', { name: /take over here/i }).click();
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  expect(await handText(page)).toBe(before);
  await expect(second.getByText(/open in another tab or app on this device/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 10_000 });
  await second.close();
});

test('a socket that dies without a close frame is noticed after a wake, and the same hand resumes on a new one (R2)', async ({ page }) => {
  test.setTimeout(60_000);
  const { roomId } = await seatedOnTurn(page);
  const before = await handText(page);

  // The room server goes silent on this socket without closing it: the
  // browser still believes it is open. This is a phone that slept through
  // the server's close frame.
  const mute = await page.request.post(`http://127.0.0.1:${ROOM_PORT}/__mute?game=whist&room=${roomId}`);
  expect(mute.status()).toBe(204);
  await expect(page.getByText(/^live$/)).toBeVisible();

  // The tab comes back to the foreground: the transport sends a keepalive at
  // once, gets nothing back within KEEPALIVE_TIMEOUT_MS (10 s), drops the
  // dead socket and reconnects on a fresh one, which the server answers. The
  // banner is up only for the reconnect backoff (~250 ms) some ten seconds
  // from now, when Playwright's visibility polling has slowed to once a
  // second, so a recorder in the page catches it instead of a poll.
  await page.evaluate(() => {
    const w = window as unknown as { __sawBanner: boolean };
    w.__sawBanner = false;
    new MutationObserver(() => {
      if (/Reconnecting…|Connecting…|Connection lost/.test(document.body.textContent ?? '')) w.__sawBanner = true;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __sawBanner: boolean }).__sawBanner), { timeout: 20_000 })
    .toBe(true);
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Reconnecting…|Connecting…|Connection lost/)).toHaveCount(0);
  expect(await handText(page)).toBe(before);
  // The new socket is a real one: a card goes through it.
  const count = Number(/(\d+) cards?/.exec((await page.getByLabel(/^Your hand: \d+ cards?$/).getAttribute('aria-label')) ?? '')![1]);
  await page.getByRole('button', { name: /^Play / }).first().click();
  await expect(page.getByLabel(new RegExp(`^Your hand: ${count - 1} cards?$`))).toBeVisible({ timeout: 10_000 });
});

// ─── Bridge over the wire (V3_HARDENING_PLAN F3) ───────────────────────────
// The room is unseeded, so the browser may sit anywhere in the auction and
// may end up declarer, dummy or a defender: the loop answers whatever the
// table asks of it (pass in the auction, the first legal card in play) and
// only asserts what holds for every seat. The server bots answer at once, so
// after each action the loop waits for the table to record it (the ledger
// or the cards change), never for the control to disappear — it is often
// back before a check could see it gone.

// A seeded deal (the room server takes `?seed=` on the room URL; bots and the
// deal derive from it): on seed 27, with the browser passing throughout, its
// partner at seat 1 declares 1NT and the browser is the dummy — so the dummy
// path runs every time, not only when the unseeded deal happens to land
// there (V3_RELEASE_READINESS R28). The seed was found by replaying the
// server's own derivation offline; if a bot change moves the contract, the
// first assertion says so.
test('bridge over remote, seeded: the browser is the dummy, its hand is exposed and the declarer plays it', async ({ page }) => {
  test.setTimeout(120_000);
  const ws = `${freshRoom('bridge')}?seed=27`;
  await openFresh(page, inviteUrl(ws, 'bridge'));
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/^Your hand: 13 cards$/)).toBeVisible({ timeout: 10_000 });
  // On a wide table the seats say the calls while they are made; the record is in the page (and shown once play starts).
  const ledger = page.locator('[aria-label="Auction record"]');
  await expect(ledger).toBeAttached({ timeout: 10_000 });

  // The declarer is a bot and the dummy never acts, so once the auction
  // ends the whole hand plays out in about a second and the next deal's
  // auction is up: a locator read after the fact sees 13 cards again. A
  // recorder in the page watches every DOM change instead and keeps what
  // the tail assertions need: the fewest cards the fan ever showed while a
  // trick counter was on screen, the highest trick reached, and whether any
  // card was ever a Play button for this viewer.
  await page.evaluate(() => {
    const rec = { minCards: 99, maxTrick: 0, playButtons: 0, ledger: '' };
    (window as unknown as { __dummyRec: typeof rec }).__dummyRec = rec;
    const sample = (): void => {
      const counter = document.querySelector('.t-trick-counter')?.textContent ?? '';
      const m = /trick (\d+) \/ 13/.exec(counter);
      if (!m) return;
      rec.maxTrick = Math.max(rec.maxTrick, Number(m[1]));
      // The auction as it stood when play began (the ledger of this deal).
      if (rec.ledger === '') rec.ledger = document.querySelector('[aria-label="Auction record"]')?.textContent ?? '';
      const fan = document.querySelector('[aria-label^="Your hand: "]')?.getAttribute('aria-label') ?? '';
      const c = /(\d+) cards?/.exec(fan);
      if (c) rec.minCards = Math.min(rec.minCards, Number(c[1]));
      rec.playButtons += document.querySelectorAll('button[aria-label^="Play "]').length;
    };
    new MutationObserver(sample).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const recorded = () =>
    page.evaluate(() => (window as unknown as { __dummyRec: { minCards: number; maxTrick: number; playButtons: number; ledger: string } }).__dummyRec);

  const pass = page.getByRole('group', { name: 'Auction call picker' }).getByRole('button', { name: /^Pass$/ });
  const playing = () => recorded().then((r) => r.maxTrick >= 1);
  // Pass at every turn until card play begins.
  for (let i = 0; i < 12 && !(await playing()); i++) {
    await expect.poll(async () => (await pass.isVisible()) || (await playing()), { timeout: 30_000 }).toBe(true);
    if (await pass.isVisible()) {
      const before = await ledger.textContent();
      await pass.click();
      await expect.poll(() => ledger.textContent(), { timeout: 10_000 }).not.toBe(before);
    }
  }
  await expect.poll(() => recorded().then((r) => r.maxTrick), { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
  const rec = await recorded();
  expect(rec.ledger, "seed 27 should make seat 1 (the browser's partner: seats 1 and 3 are a side) the declarer in 1NT").toMatch(/1NT|1 ?NT|notrump/i);
  // The dummy never plays: no card was ever a button for this viewer, yet
  // its hand shrank as the declarer played it.
  expect(rec.playButtons, 'seed 27 should make the browser the dummy (seat 1 declares); a bot change may have moved the contract').toBe(0);
  expect(rec.minCards).toBeLessThan(13);
});

test('bridge over remote: the auction is shown, the browser calls through it, and card play begins', async ({ page }) => {
  test.setTimeout(120_000);
  const ws = freshRoom('bridge');
  await openFresh(page, inviteUrl(ws, 'bridge'));
  await expect(page.getByText(/^live$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/^Your hand: 13 cards$/)).toBeVisible({ timeout: 10_000 });

  // The deal opens in the auction: the ledger is up before any card is played.
  // On a wide table the seats say the calls while they are made; the record is in the page (and shown once play starts).
  const ledger = page.locator('[aria-label="Auction record"]');
  await expect(ledger).toBeAttached({ timeout: 10_000 });
  await expect(page.getByText(/^trick \d+ \/ 13$/)).toHaveCount(0);

  const picker = page.getByRole('group', { name: 'Auction call picker' });
  const pass = picker.getByRole('button', { name: /^Pass$/ });
  const card = page.getByRole('button', { name: /^Play / }).first();
  const fan = page.getByLabel(/^Your hand: \d+ cards?$/);
  const dummy = page.getByText(/^Dummy ·/);
  // Trick 2 open (or later): the opening trick is complete, so every seat,
  // the dummy included, has played a card.
  const pastFirstTrick = page.getByText(/^trick ([2-9]|1[0-3]) \/ 13$/);
  // A passed-out board is scored and redealt; dismiss its summary if it lingers.
  const summary = page.getByRole('dialog', { name: /^(Hand|Match) complete$/ });

  const text = (l: ReturnType<Page['getByText']>) => l.innerText({ timeout: 1_000 }).catch(() => '');
  const tableState = async () =>
    [
      await ledger.textContent({ timeout: 1_000 }).catch(() => ''),
      await fan.getAttribute('aria-label', { timeout: 1_000 }).catch(() => ''),
      await text(page.getByText(/^trick \d+ \/ 13$/)),
      await page.getByRole('button', { name: /^Play / }).count(),
    ].join('|');

  let calls = 0;
  let sawDummy = false;
  let reachedAt: string | null = null;
  for (let i = 0; i < 200 && reachedAt === null; i++) {
    await expect(pastFirstTrick.or(pass).or(card).or(summary).first()).toBeVisible({ timeout: 30_000 });
    if (!sawDummy && (await dummy.isVisible())) sawDummy = true;
    if (await pastFirstTrick.isVisible()) {
      reachedAt = ((await pastFirstTrick.textContent()) ?? '').trim(); // textContent: the counter is CSS-uppercased
      break;
    }
    const before = await tableState();
    if (await pass.isVisible()) {
      await pass.click();
      calls++;
    } else if (await card.isVisible()) {
      await card.click();
    } else if (await summary.isVisible()) {
      await summary.getByRole('button', { name: /^(dismiss|close)$/i }).click().catch(() => {});
      await expect(summary).toHaveCount(0, { timeout: 10_000 });
      continue;
    } else {
      continue;
    }
    await expect.poll(tableState, { timeout: 10_000 }).not.toBe(before);
  }

  expect(reachedAt, 'card play should get past the first trick').not.toBeNull();
  expect(calls, 'the browser should have made at least one auction call').toBeGreaterThan(0);
  if (reachedAt !== 'trick 13 / 13') {
    // Mid-play: every seat has played to trick 1, the viewer's own hand
    // included, and the viewer still holds the rest.
    const label = await fan.getAttribute('aria-label');
    expect(Number(/(\d+) cards?/.exec(label ?? '')![1])).toBeLessThan(13);
  } else {
    // The whole contract was played before the browser looked: that only
    // happens when the viewer is the dummy (the server's declarer plays both
    // hands at once, and a defender or declarer would have had to act). It is
    // the scoring screen: all 13 tricks were played, and the fan is gone.
    expect(sawDummy, 'a viewer who saw a separate dummy panel must have had to play').toBe(false);
    await expect(fan).toHaveCount(0);
  }
  if (!sawDummy && reachedAt !== 'trick 13 / 13') sawDummy = await dummy.isVisible();
  test.info().annotations.push({
    type: 'bridge seat',
    description: reachedAt === 'trick 13 / 13' ? 'dummy' : sawDummy ? 'declarer or defender' : 'dummy (mid-play)',
  });
  // The contract's auction record stays on screen through play.
  await expect(ledger).toBeVisible();
});

// ─── Choosing chairs before the deal (wire v14) ─────────────────────────────

test('two friends at a table: the second makes the first their partner, either deals, and they sit opposite', async ({ browser }) => {
  // Two bots at the table (`?bots=2`), so the room is one for friends: chairs
  // can be changed and the cards wait for someone to deal.
  const ws = `${freshRoom('whist')}?bots=2`;
  const seatAs = async (name: string) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem('pw-fresh') !== null) return;
      window.localStorage.clear();
      window.sessionStorage.setItem('pw-fresh', '1');
    });
    await page.goto(inviteUrl(ws, 'whist'));
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'join the table' }).click({ timeout: 10_000 });
    return { context, page };
  };
  const ada = await seatAs('Ada');
  const seats = (page: Page) => page.getByRole('group', { name: 'Seats' });
  // Alone with two bots and an open chair: nothing is dealt, and she could deal now.
  await expect(seats(ada.page)).toBeVisible({ timeout: 10_000 });
  await expect(ada.page.getByRole('button', { name: /^Deal now, with a bot in the open chair$/ })).toBeVisible();
  await expect(ada.page.getByRole('button', { name: 'My partner sits here' })).toBeVisible();

  const ben = await seatAs('Ben');
  // The table is full and waits: Ben arrived as Ada's opponent.
  await expect(ben.page.getByRole('button', { name: /^deal the cards$/i })).toBeVisible({ timeout: 10_000 });
  await expect(ben.page.getByLabel(/Your hand: \d+ cards/)).toHaveCount(0);
  await ben.page.getByRole('button', { name: 'Partner with Ada' }).click();
  // Now she is his partner (no button on a partner's chair), and he is hers.
  await expect(ben.page.getByRole('button', { name: 'Partner with Ada' })).toHaveCount(0, { timeout: 10_000 });
  await expect(seats(ben.page).getByText('your partner')).toBeVisible();
  await expect(ada.page.getByRole('button', { name: 'Partner with Ben' })).toHaveCount(0, { timeout: 10_000 });

  // Either may deal. Both get thirteen cards and see each other's name at the table.
  await ada.page.getByRole('button', { name: /^deal the cards$/i }).click();
  await expect(ada.page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 10_000 });
  await expect(ben.page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 10_000 });
  await expect(ada.page.getByText('Ben').first()).toBeVisible();
  await expect(ben.page.getByText('Ada').first()).toBeVisible();

  await ada.context.close();
  await ben.context.close();
});

// ─── House rules at a friends' table ────────────────────────────────────────

test('a friends\' table made with a house rule tells both friends, waiting and at the table', async ({ browser }) => {
  // The room as create-match mints it for a host with "A made bid is worth 5" on (`?rules=`).
  const ws = `${freshRoom('underTheRose')}?bots=2&rules=madeBidFive`;
  const seatAs = async (name: string) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem('pw-fresh') !== null) return;
      window.localStorage.clear();
      window.sessionStorage.setItem('pw-fresh', '1');
    });
    await page.goto(inviteUrl(ws, 'underTheRose'));
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'join the table' }).click({ timeout: 10_000 });
    return { context, page };
  };
  const ada = await seatAs('Ada');
  const ben = await seatAs('Ben');
  const rules = (page: Page) => page.getByLabel('House rules at this table');
  // Before the deal, from the room's address; the other rule, which is off, is not named.
  await expect(rules(ada.page)).toHaveText('House rules: A made bid is worth 5', { timeout: 10_000 });
  await expect(rules(ben.page)).toHaveText('House rules: A made bid is worth 5', { timeout: 10_000 });

  // At the table, from the match the server holds.
  await ben.page.getByRole('button', { name: /^deal the cards$/i }).click();
  for (const { page } of [ada, ben]) {
    // Dealt: the hand opens with the card each player turns face down.
    await expect(page.getByRole('button', { name: 'Turn it down' })).toBeVisible({ timeout: 10_000 });
    // (A phone keeps the line with the scores, behind their button: there, not on the felt.)
    await expect(rules(page)).toHaveText('House rules: A made bid is worth 5');
  }
  await ada.context.close();
  await ben.context.close();
});
