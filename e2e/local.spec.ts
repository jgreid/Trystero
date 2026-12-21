// The local loop, end-to-end in a real browser (V3_HARDENING_PLAN F3).
//
// The unit suite drives `useMatch` and the components under jsdom; this is
// where the whole local experience runs against the production bundle:
// hot-seat handoff, the settings round-trip through localStorage, the
// observation panel's tournament, the replay viewer, the hand summary's
// Continue, and the match-end banner.
//
// Every test starts from a seeded `trystero:v1` settings blob (fast bots) and
// a fixed `?seed=` so the deals are reproducible. Nothing sleeps to
// synchronise: each step waits on a UI condition with an explicit budget. A
// Whist hand at the fast bot speed takes ~40 s (52 plays at 400 ms plus the
// 1.4 s trick hold), which is what the per-test timeouts are sized for.

import { expect, test, type Page } from '@playwright/test';

type Seat = 'human' | 'random' | 'novice' | 'tactician';

interface LocalSetup {
  /** Partial SettingsSnapshot; persistence.sanitizeSettings fills the rest. */
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly seed?: number;
  /** Picker tile to start from (a substring of the tile's accessible name). */
  readonly tile?: RegExp;
}

const ALL_BOTS: readonly Seat[] = ['tactician', 'tactician', 'tactician', 'tactician'];

/**
 * Open the app with the given settings persisted, pick a game on the Welcome
 * modal and begin. Storage is written once per tab (a sessionStorage flag),
 * so a reload finds what the page itself saved since.
 */
async function startLocal(page: Page, setup: LocalSetup = {}): Promise<void> {
  const settings = setup.settings ?? {};
  await page.addInitScript((s) => {
    if (window.sessionStorage.getItem('pw-seeded') !== null) return;
    window.localStorage.clear();
    if (s !== null) {
      // `bots: 3`: a save that has met the current bots, so a seeded Tactician or Random seat stays one.
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { bots: 3, ...s } }));
    }
    window.sessionStorage.setItem('pw-seeded', '1');
  }, Object.keys(settings).length > 0 ? settings : null);
  await page.goto(setup.seed !== undefined ? `/?seed=${setup.seed}` : '/');

  const welcome = page.getByRole('dialog');
  await expect(welcome).toBeVisible({ timeout: 10_000 });
  // A game off the front page is behind the back room's door (4.7); the door is shut on a fresh profile.
  const door = welcome.getByRole('button', { name: /^The back room ·/ });
  if (setup.tile && (await door.count()) > 0) await door.click();
  await welcome.getByRole('button', { name: setup.tile ?? /whist/i }).first().click();
  // Bots play under the splash, so the CTA may already read "Restart Whist".
  await page.getByRole('button', { name: /^(begin|restart\b.*)$/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** The persisted settings blob, as the page wrote it. */
function storedSettings(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem('trystero:v1');
    if (raw === null) return null;
    try {
      return (JSON.parse(raw) as { settings?: Record<string, unknown> }).settings ?? null;
    } catch {
      return null;
    }
  });
}

/** The right-rail "hand N" badge (its spans concatenate without spaces). */
const matchBadge = (page: Page) => page.locator('.t-log .t-match-badge');
/** Where the column says the match's target: the score pad's heading ("Score to 5"), or the badge where there is no pad. */
const matchTarget = (page: Page, n: number) => page.locator('.t-log').getByText(new RegExp(`(Score to|target)\\s*${n}$`, 'i')).first();

/** The per-hand summary dialog (Hand complete / Match complete). */
const handSummary = (page: Page) => page.getByRole('dialog', { name: /^(Hand|Match) complete$/ });

// ─── 1. Hot-seat handoff ────────────────────────────────────────────────────

test('hot-seat: the turn passing to the other human raises the handoff curtain, and ready shows their hand', async ({ page }) => {
  test.setTimeout(90_000);
  await startLocal(page, {
    seed: 11,
    settings: { gameId: 'whist', seats: ['human', 'tactician', 'human', 'tactician'], botSpeed: 'fast' },
  });

  const fan = page.getByLabel(/^Your hand: \d+ cards?$/);
  const playable = page.getByRole('button', { name: /^Play / });
  const curtain = page.getByRole('dialog', { name: /^Pass device to P[12]$/ });

  // Play P1's cards (and any P2 turns we have already been handed) until the
  // turn moves to the human who is not holding the device.
  let handedTo: string | null = null;
  let before = '';
  for (let i = 0; i < 40 && handedTo === null; i++) {
    await expect(curtain.or(playable).first()).toBeVisible({ timeout: 20_000 });
    if (await curtain.isVisible()) {
      handedTo = (await curtain.getAttribute('aria-label'))!.replace('Pass device to ', '');
      // The fan behind the curtain is still the previous holder's.
      before = await fan.innerText();
      break;
    }
    const cards = await fan.getAttribute('aria-label');
    await playable.first().click();
    // The click went through: the fan shrank, or the curtain came up at once.
    await expect
      .poll(async () => (await curtain.isVisible()) || (await fan.getAttribute('aria-label')) !== cards, {
        timeout: 10_000,
      })
      .toBe(true);
  }
  expect(handedTo, 'the handoff curtain should appear within the first tricks').not.toBeNull();

  // The curtain names the next player and hides the table until they are ready.
  await expect(curtain.getByText('pass to')).toBeVisible();
  await expect(curtain.getByText(handedTo!, { exact: true })).toBeVisible();
  await expect(curtain.getByText('your turn to play')).toBeVisible();
  await curtain.getByRole('button', { name: /^ready$/i }).click();
  await expect(curtain).toHaveCount(0);

  // Now it is that player's hand on screen, and it is theirs to play.
  await expect(playable.first()).toBeVisible({ timeout: 10_000 });
  const after = await fan.innerText();
  expect(after).not.toBe(before);
  const n = Number(/(\d+) cards?/.exec((await fan.getAttribute('aria-label')) ?? '')![1]);
  await playable.first().click();
  await expect(page.getByLabel(new RegExp(`^Your hand: ${n - 1} cards?$`))).toBeVisible({ timeout: 10_000 });

  // The other human is next to act after this player (the seats alternate
  // with a bot between them): the curtain comes back up for them.
  const other = handedTo === 'P1' ? 'P2' : 'P1';
  const back = page.getByRole('dialog', { name: `Pass device to ${other}` });
  await expect(back).toBeVisible({ timeout: 20_000 });
  await back.getByRole('button', { name: /^ready$/i }).click();
  await expect(back).toHaveCount(0);
  await expect(playable.first()).toBeVisible({ timeout: 10_000 });
  expect(await fan.innerText()).not.toBe(after);
});

// ─── 2. Settings round-trip ────────────────────────────────────────────────

test('settings round-trip: theme, bot speed, a seat strategy and the target survive a reload', async ({ page }) => {
  test.setTimeout(60_000);
  await startLocal(page, { seed: 3 });
  const html = page.locator('html');
  await expect(html).not.toHaveClass(/theme-light/);

  await page.getByRole('button', { name: /^settings$/i }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible({ timeout: 10_000 });

  // Game tab (the default): game at 5 instead of Whist's default 7.
  await settings.getByRole('button', { name: /^5$/ }).click();
  // Bots tab: slow bots, and West becomes the novice.
  await settings.getByRole('button', { name: /^bots$/i }).click();
  await settings.getByRole('button', { name: /^slow$/i }).click();
  await settings.getByLabel('West', { exact: true }).selectOption('novice');
  // Visual tab: Paris by day (the light theme) applies at once.
  await settings.getByRole('button', { name: /^visual$/i }).click();
  await settings.getByRole('button', { name: 'Paris by day' }).click();
  await expect(html).toHaveClass(/theme-light/);

  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);

  const saved = {
    theme: 'light',
    botSpeed: 'slow',
    targetScore: 5,
    seats: ['human', 'novice', 'forecaster', 'forecaster'],
  };
  await expect.poll(() => storedSettings(page)).toMatchObject(saved);

  await page.reload();
  // The theme is applied on boot, before any interaction.
  await expect(html).toHaveClass(/theme-light/, { timeout: 10_000 });
  expect(await storedSettings(page)).toMatchObject(saved);

  // The Welcome modal may reopen on boot (no progress to resume): dismiss it.
  const welcome = page.getByRole('dialog');
  if (await welcome.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(welcome).toHaveCount(0);
  }
  // The Settings UI reads the same values back.
  await page.getByRole('button', { name: /^settings$/i }).click();
  await expect(settings).toBeVisible({ timeout: 10_000 });
  await settings.getByRole('button', { name: /^bots$/i }).click();
  await expect(settings.getByLabel('West', { exact: true })).toHaveValue('novice');
  await expect(settings.getByLabel('North', { exact: true })).toHaveValue('forecaster');
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  // And the match itself runs to the persisted target.
  await expect(matchTarget(page, 5)).toBeVisible();
});

// ─── 3. Tournament: Run 10 ─────────────────────────────────────────────────

test('observation mode: Run 10 plays a tournament and the summary reports 10 hands', async ({ page }) => {
  test.setTimeout(120_000);
  await startLocal(page, { seed: 5, settings: { gameId: 'whist', seats: ALL_BOTS, botSpeed: 'fast' } });

  await expect(page.getByText(/^observation$/i)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /^run 10$/i }).click();

  const summary = page.getByRole('dialog', { name: 'Tournament summary' });
  await expect(summary).toBeVisible({ timeout: 90_000 });
  await expect(summary.getByText(/^tournament complete$/i)).toBeVisible();
  await expect(summary.getByText(/^10 hands$/)).toBeVisible();
  await expect(summary.getByText(/^this run$/i)).toBeVisible();
  // One stats row per seat; the per-seat win counts cover at most the 10 hands.
  const rows = summary.locator('tbody tr');
  await expect(rows).toHaveCount(4);
  let wins = 0;
  for (let i = 0; i < 4; i++) {
    const cell = await rows.nth(i).locator('td').nth(1).innerText();
    wins += Number(/^\s*(\d+)/.exec(cell)![1]);
  }
  expect(wins).toBeGreaterThan(0);
  expect(wins).toBeLessThanOrEqual(20); // partnership games credit both partners

  await summary.getByRole('button', { name: /^close$/i }).click();
  await expect(summary).toHaveCount(0);
});

// ─── 3b. The page holds still as the trick list grows ─────────────────────

test('a laptop window: neither the page nor the log column scrolls as tricks pile up', async ({ page }) => {
  // The trick list's screen-reader labels are absolutely placed; before the log
  // column contained them, each row scrolled out of the column lengthened the
  // page, so a Chrome window scrolled by a few pixels more with every trick.
  // The column itself gives way too: the earliest tricks fold into one row and
  // the parts the table already says stand down, before a scroll bar appears.
  // A seated player: a table of four bots puts the observation panel in the column too.
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 765 });
  // At the Beginner level: the other levels list the last trick alone, which has nothing to fold.
  await startLocal(page, { seed: 5, settings: { gameId: 'whist', botSpeed: 'fast', cardPlay: 'tap', density: { whist: 'learn' } } });
  const log = page.getByRole('region', { name: 'Tricks so far' });
  const rows = log.locator('tbody tr');
  const legal = page.locator('.t-fan [aria-label^="Play "]:not([aria-disabled="true"])');
  // Play any legal card on each turn until the twelfth trick is in the list.
  await expect(async () => {
    if ((await rows.count()) > 0 && (await rows.last().locator('td').first().textContent()) === '12') return;
    if ((await legal.count()) > 0) await legal.first().click({ timeout: 1_000 }).catch(() => {});
    throw new Error('the hand is still being played');
  }).toPass({ timeout: 120_000, intervals: [150] });
  await expect(log.getByRole('button', { name: /^Tricks 1 to \d+: show$/ })).toBeVisible();
  const over = await page.evaluate(() => {
    const col = document.querySelector('aside.t-log')!;
    return { page: document.documentElement.scrollHeight - window.innerHeight, column: col.scrollHeight - col.clientHeight };
  });
  expect(over.page, 'px the page runs past the window').toBeLessThanOrEqual(0);
  expect(over.column, 'px the log column scrolls').toBeLessThanOrEqual(1);
});

test('the Data view: Stats waits behind the header\u2019s Data button, and the pack map is nowhere at Normal', async ({ page }) => {
  // Stats (a look back) used to be a fold in the score column, and opening it
  // mid-hand cost the column a scroll bar. It now lives in the Data view with
  // the match line: the column carries neither, the header's "Data" button
  // opens them over the table, and a phone (one "Scores" button) finds them
  // at the foot of its scores sheet. The pack map is in neither place at the
  // Normal level: played cards are not open information.
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startLocal(page, { seed: 5, tile: /cutthroat/i, settings: { gameId: 'cutthroatWhist', botSpeed: 'fast', cardPlay: 'tap', targetScore: 60 } });
  const log = page.getByRole('region', { name: 'The last trick' });
  const rows = log.locator('tbody tr');
  const legal = page.locator('.t-fan [aria-label^="Play "]:not([aria-disabled="true"])');
  const next = handSummary(page).getByRole('button', { name: /^next hand$/i });
  let hands = 1;
  // Play through hand one and on to the sixth trick of hand two (a long match, so there is a hand two).
  await expect(async () => {
    if (hands === 2 && (await rows.count()) > 0 && (await rows.last().locator('td').first().textContent()) === '6') return;
    if ((await next.count()) > 0) {
      await next.click({ timeout: 1_000 });
      hands = 2;
    } else if ((await legal.count()) > 0) await legal.first().click({ timeout: 1_000 }).catch(() => {});
    throw new Error('the hands are still being played');
  }).toPass({ timeout: 200_000, intervals: [150] });
  const column = page.locator('aside.t-log');
  // Normal lists the last trick alone: the sixth, under its own number.
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Tricks so far' })).toHaveCount(0);
  await expect(column.locator('details.t-stats')).toHaveCount(0);
  await expect(column.getByRole('region', { name: /the pack/i })).toHaveCount(0);
  expect(await column.evaluate((col) => col.scrollHeight - col.clientHeight), 'px the log column scrolls').toBeLessThanOrEqual(1);

  const header = page.getByRole('banner');
  await header.getByRole('button', { name: 'Data' }).click();
  const data = page.getByRole('dialog', { name: 'Data' });
  await expect(data.getByRole('button', { name: /^reset$/i })).toBeVisible();
  await expect(data.getByRole('region', { name: /the pack/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(data).toBeHidden();

  // A phone keeps its one sheet: no Data button, and the same panels after the scores.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(header.getByRole('button', { name: 'Data' })).toBeHidden();
  await header.getByRole('button', { name: 'Scores' }).click();
  await expect(page.getByRole('dialog', { name: 'Scores and history' }).getByRole('button', { name: /^reset$/i })).toBeAttached();
});

test('the Ledger look: the column fits through a second hand', async ({ page }) => {
  // Ledger hangs its section marks in the column's gutter. One hung below a
  // short panel made the column's two measures disagree, and the fold traded
  // places with the unfold until React gave up (error 185) early in hand two.
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 765 });
  await startLocal(page, { seed: 3, tile: /cutthroat/i, settings: { gameId: 'cutthroatWhist', look: 'ledger', botSpeed: 'fast', cardPlay: 'tap', targetScore: 60 } });
  const rows = page.getByRole('region', { name: 'The last trick' }).locator('tbody tr');
  const legal = page.locator('.t-fan [aria-label^="Play "]:not([aria-disabled="true"])');
  const next = handSummary(page).getByRole('button', { name: /^next hand$/i });
  let hands = 1;
  let worst = 0;
  await expect(async () => {
    await expect(page.getByText(/something broke/i)).toHaveCount(0);
    if (hands === 2 && (await rows.count()) > 0 && (await rows.last().locator('td').first().textContent()) === '6') return;
    if ((await next.count()) > 0) {
      await next.click({ timeout: 1_000 }).catch(() => {});
      hands = 2;
    } else if ((await legal.count()) > 0) {
      worst = Math.max(worst, await page.evaluate(() => { const col = document.querySelector('aside.t-log')!; return col.scrollHeight - col.clientHeight; }));
      await legal.first().click({ timeout: 1_000 }).catch(() => {});
    }
    throw new Error('the hands are still being played');
  }).toPass({ timeout: 200_000, intervals: [150] });
  expect(worst, 'px the log column scrolled at its worst, measured on each of the player’s turns').toBeLessThanOrEqual(1);
});

// ─── 4. Replay viewer ──────────────────────────────────────────────────────

test('replay viewer: from the hand summary, step with next and ArrowRight, close with Esc', async ({ page }) => {
  test.setTimeout(150_000);
  await startLocal(page, { seed: 7, settings: { gameId: 'whist', seats: ALL_BOTS, botSpeed: 'fast' } });

  const summary = handSummary(page);
  await expect(summary).toBeVisible({ timeout: 120_000 });
  await summary.getByRole('button', { name: /^replay hand$/i }).click();

  const replay = page.getByRole('dialog', { name: 'Replay viewer' });
  await expect(replay).toBeVisible({ timeout: 10_000 });
  const counter = replay.getByText(/^step \d+ \/ \d+/);
  await expect(counter).toHaveText(/^step 1 \/ \d+/);
  const total = Number(/\/ (\d+)/.exec(await counter.innerText())![1]);
  expect(total).toBeGreaterThan(2);
  await expect(replay.getByText(/^replay · hand 1$/i)).toBeVisible();

  await replay.getByRole('button', { name: /^next$/i }).click();
  await expect(counter).toHaveText(new RegExp(`^step 2 / ${total}`));
  await page.keyboard.press('ArrowRight');
  await expect(counter).toHaveText(new RegExp(`^step 3 / ${total}`));

  await page.keyboard.press('Escape');
  await expect(replay).toHaveCount(0);
  // Back on the hand summary it was opened from.
  await expect(summary).toBeVisible();

  // Reopened, it starts over; End jumps to the last trick, and Esc still
  // closes it — End disables the focused step button and drops focus to
  // <body>, which Esc used to be lost in (useDialog now listens on document).
  await summary.getByRole('button', { name: /^replay hand$/i }).click();
  await expect(counter).toHaveText(/^step 1 \/ \d+/, { timeout: 10_000 });
  await replay.getByRole('button', { name: 'next' }).click();
  await page.keyboard.press('End');
  await expect(counter).toHaveText(new RegExp(`^step ${total} / ${total}`));
  await expect(replay.getByText(/^trick 13 of 13$/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(replay).toHaveCount(0);
  // Only the replay closed: the summary under it is still up.
  await expect(summary).toBeVisible();
});

// ─── 5. Hand summary → next hand ───────────────────────────────────────────

test('hand summary: Continue deals hand 2', async ({ page }) => {
  test.setTimeout(150_000);
  await startLocal(page, { seed: 9, settings: { gameId: 'whist', seats: ALL_BOTS, botSpeed: 'fast' } });
  await expect(matchBadge(page)).toHaveText(/^hand\s*1\b/i, { timeout: 10_000 });

  const summary = handSummary(page);
  await expect(summary).toBeVisible({ timeout: 120_000 });
  await expect(summary).toHaveAccessibleName('Hand complete');
  // The heading is the hand's own story, under which hand it was.
  await expect(summary.getByText(/^hand 1$/i)).toBeVisible();
  await expect(summary.locator('.t-sum-story')).toHaveText(/\w/);

  await summary.getByRole('button', { name: /^next hand$/i }).click();
  await expect(summary).toHaveCount(0);
  await expect(matchBadge(page)).toHaveText(/^hand\s*2\b/i, { timeout: 10_000 });
  // A fresh deal: the felt's counter is back at the first trick.
  await expect(page.getByText(/^trick 1 \/ 13$/)).toBeVisible({ timeout: 10_000 });
});

// ─── 6. Match end ──────────────────────────────────────────────────────────

test('match end: a one-point match ends after the first hand and names the winner', async ({ page }) => {
  test.setTimeout(150_000);
  await startLocal(page, {
    seed: 13,
    settings: { gameId: 'whist', seats: ALL_BOTS, botSpeed: 'fast', targetScore: 1 },
  });
  await expect(matchTarget(page, 1)).toBeVisible({ timeout: 10_000 });

  const summary = handSummary(page);
  await expect(summary).toBeVisible({ timeout: 120_000 });
  // A Whist hand always gives one side at least one odd trick: target 1 is hit.
  await expect(summary).toHaveAccessibleName('Match complete');
  await expect(summary.getByText(/^match complete in 1 hand$/i)).toBeVisible();

  const heading = summary.getByText(/ (?:wins|win|tie)$/);
  await expect(heading).toBeVisible();
  // The words as written: a look may set the heading in capitals, which `innerText` would hand back.
  const text = (await heading.textContent()) ?? '';
  const named = /^(.+?) (?:wins|win|tie)$/.exec(text);
  expect(named, `winner heading: "${text}"`).not.toBeNull();
  // Every name in the heading is one of the four players at the table.
  // (Whist's summary has no table of figures, so no row of names: the four
  // hands of the recap are each labelled "<name>'s hand: 13 cards".)
  const players = (await summary.getByRole('group', { name: /'s hand: \d+ cards$/ }).evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? '')))
    .map((t) => t.replace(/'s hand: \d+ cards$/, ''));
  expect(players).toHaveLength(4);
  // Whist is a partnership game: "A and B win".
  for (const name of named![1]!.split(/, | and /)) {
    expect(players, `"${name}" should be a player at the table`).toContain(name);
  }

  // The match is over: Continue offers a new match, which starts from hand 1.
  await summary.getByRole('button', { name: /^new match$/i }).click();
  await expect(summary).toHaveCount(0);
  await expect(matchBadge(page)).toHaveText(/^hand\s*1\b/i, { timeout: 10_000 });
});

// ─── The guided hand (4.0) ──────────────────────────────────────────────────

test('guided hand: the coach names a move and makes it, the lesson line leaves after the first move, and End lesson ends it', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto('/');
  const welcome = page.getByRole('dialog');
  await expect(welcome).toBeVisible({ timeout: 10_000 });
  await welcome.getByRole('button', { name: /^hearts/i }).first().click();
  await page.getByRole('button', { name: /^guided hand$/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The game's aim and what the pass is for, over the table; the coach's pass on a button.
  await expect(page.getByText(/Tricks are bad here/)).toBeVisible({ timeout: 10_000 });
  const coach = page.getByRole('note', { name: 'Coach' });
  const move = coach.getByRole('button', { name: /^Pass / });
  await expect(move).toBeVisible({ timeout: 15_000 });
  await move.click();
  // The pass is made: the lesson line for the pass has gone, and the play gets its own.
  await expect(page.getByText(/Tricks are bad here/)).toHaveCount(0);
  await expect(page.getByText(/When you are out of the suit led/)).toBeVisible({ timeout: 15_000 });
  // At the first card the coach marks its card in the hand and names it.
  const play = coach.getByRole('button', { name: /^Play / });
  await expect(play).toBeVisible({ timeout: 20_000 });
  const named = (await play.innerText()).replace(/^Play /, '');
  await expect(page.getByRole('button', { name: `Play ${named}`, exact: true }).first()).toBeVisible();
  // No sideways or downward scroll on a laptop while the lesson is up.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);

  await coach.getByRole('button', { name: 'End lesson' }).click();
  await expect(page.getByRole('note', { name: 'Coach' })).toHaveCount(0);
  const stored = await storedSettings(page);
  expect(stored?.guide).toBeUndefined();
  expect((stored?.density as Record<string, string> | undefined)?.hearts).toBe('learn');
});

test('a table of six: Oh Hell deals to six, a trick is played round, and a reload keeps the size of the table', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await startLocal(page, {
    seed: 21,
    tile: /oh hell/i,
    settings: { gameId: 'whist', seats: ['human', 'tactician', 'tactician', 'tactician'], botSpeed: 'fast', tableSize: { ohHell: 6 } },
  });
  // Five other chairs, each with a seat card; eight cards in hand (fifty-one cards over six).
  const others = page.getByRole('button', { name: /: seat card$/ });
  await expect(others).toHaveCount(5, { timeout: 10_000 });
  await expect(page.getByLabel('Your hand: 8 cards')).toBeVisible();

  // Bid when it is our turn, then play to the first trick.
  const bid = page.getByRole('button', { name: /^Bid \d+$/ }).first();
  await expect(bid).toBeVisible({ timeout: 30_000 });
  await bid.click();
  const playable = page.getByRole('button', { name: /^Play / });
  await expect(playable.first()).toBeVisible({ timeout: 30_000 });
  await playable.first().click();
  const counter = page.locator('.t-trick-counter').first();
  await expect(counter).toHaveText(/trick 2 \/ 8/, { timeout: 30_000 });
  await expect(page.getByLabel('Your hand: 7 cards')).toBeVisible({ timeout: 30_000 });

  // A seeded page deals afresh on reload: the table it deals to is still the six-seat one.
  await page.reload();
  await expect(page.getByRole('button', { name: /: seat card$/ })).toHaveCount(5, { timeout: 10_000 });
  await expect(page.getByLabel('Your hand: 8 cards')).toBeVisible();
  const stored = await storedSettings(page);
  expect((stored?.tableSize as Record<string, number> | undefined)?.ohHell).toBe(6);
  expect(errors).toEqual([]);
});
