// Phones (V3_HARDENING_PLAN E1). Runs only in the `mobile` Playwright project
// (iPhone 13 metrics — 390 × 664 CSS px, touch, mobile UA — on Chromium) and
// asserts the layout properties the plan's definition of done names:
//   - no horizontal page scroll on any screen;
//   - the four cards of a trick never overlap (also at 320 px);
//   - the hand fan is on screen without scrolling (it sticks to the bottom);
//   - a fan card is a ≥ 44 px tap target;
//   - the Settings modal fits the screen on every tab;
//   - the trick area and the fan are on screen together (R16);
//   - a phone held sideways is one screen: the whole trick above a one-row
//     hand, nothing scrolling (R15, the 2026-12-11 sideways table);
//   - the log (scores, history) is a bottom sheet behind the header's
//     "Scores" button, not panels stacked under the hand (4.0);
//   - cards play tap-then-confirm on a touch screen (4.0 card-play setting);
//   - Bridge's call picker rides in the dock with the hand, every call button
//     on screen and not covered (playtest 2026-12-06: the sticky hand covered
//     bid levels 1–4), the three lowest open levels at first so the seats stay
//     in view, and its buttons hold still while a bid's meaning shows, so the
//     bid tapped is the bid made;
//   - the take-back slip hangs on the dock: it covers neither the goal bar
//     nor the trick, and the hand does not move as it comes and goes.
//   - the polish sprint of 2026-12-13: an upright phone in Safari (390 × 664)
//     is one screen through a trick, first-run question and all, and the felt
//     holds still as a card is armed; the side seats stand whole above an
//     open call box; a name over a column of the hand summary is one line and
//     the summary's buttons are in reach on a phone held sideways; an upright
//     iPad's header is one row; on a laptop the first-run question stands in
//     the header's row.
//   - the leftovers pass of 2026-12-14: every phone from 320 × 568 to
//     412 × 760 is one screen in the looks that take the most room, header in
//     one row; a short laptop's (1366 × 650) trick cards stand apart at 105 px
//     and up; Bridge there keeps its column from scrolling and the dummy's
//     four suits clear of Take back; Settings' Game, Bots and Visual tabs do
//     not scroll on a phone.
//   - the bigger table of 2026-12-14: on a 1280 × 800 window the four cards
//     of a trick are 130 px tall or more in every look that frames the felt
//     differently, stand apart, lie inside the felt and under the row of
//     seats, and the page does not scroll; an upright tablet's too (and no more than 19 % of the window's height: in step with the hand).
//     Bridge's dummy there is a hand of cards 60 px wide and up, inside the
//     felt and clear of the trick.
//   - the decision on the felt, 2026-12-14: on a 1280 × 800 window Bridge's bid grid fills its frame (a button
//     80 px wide or more) with the three calls inside it, and the cards chosen for a Hearts pass stand on the
//     felt above the hand, as tall as the hand's or taller, the page not scrolling.

import { expect, test, type Locator, type Page } from '@playwright/test';
import { openBackRoom } from './backRoom.js';

const ROOM_PORT = Number(process.env['E2E_ROOM_PORT'] ?? 8788);

async function noHorizontalScroll(page: Page, where: string): Promise<void> {
  // Against the device width, not `innerWidth`: a mobile browser that finds
  // content wider than the screen zooms out, widening `innerWidth` with it.
  const device = page.viewportSize()!.width;
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(innerWidth, `${where}: the page zoomed out to ${innerWidth}px`).toBeLessThanOrEqual(device);
  expect(scrollWidth, `${where}: page is ${scrollWidth}px wide on a ${device}px screen`).toBeLessThanOrEqual(device);
}

async function openFresh(page: Page, url = '/'): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.goto(url);
}

async function startWhist(page: Page): Promise<void> {
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await noHorizontalScroll(page, 'welcome modal');
  await openBackRoom(page);
  await page.getByRole('button', { name: /whist/i }).first().click();
  await noHorizontalScroll(page, 'welcome intro');
  await page.getByRole('button', { name: /^begin$/i }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  // A game's first run asks "New to this game?" (4.0); a regular says no.
  await page.getByRole('button', { name: 'I know it' }).click();
}

/** Phones default to tap-then-confirm (4.0): the first tap raises the card, the second plays it. */
async function tapToPlay(card: Locator): Promise<void> {
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await card.click();
}

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Play our cards until a full trick is on the felt; return the four cards' boxes. */
async function fullTrickBoxes(page: Page): Promise<Box[]> {
  const trickCards = page.getByTestId('trick-card');
  for (let attempt = 0; attempt < 6; attempt++) {
    const legal = page.getByRole('button', { name: /^Play / }).first();
    await expect(legal).toBeVisible({ timeout: 15_000 });
    await tapToPlay(legal);
    try {
      await expect(trickCards).toHaveCount(4, { timeout: 8_000 });
    } catch {
      continue; // the trick was still open behind us; play again
    }
    // At rest: the card that completed the trick arrives from its seat (play.css `t-play-in`, 240 ms).
    await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === 't-play-in'));
    // All four in one reading of the page: the trick is swept a moment after it is full, and a card asked
    // for one at a time after that was waited on until the test timed out (WebKit in CI, 2026-12-17).
    // The card itself, not its "led"/"wins" label.
    const boxes: Box[] = await trickCards.evaluateAll((els) =>
      els.flatMap((el) => {
        const card = el.querySelector(':scope > div');
        if (!card) return [];
        const r = card.getBoundingClientRect();
        return [{ x: r.x, y: r.y, width: r.width, height: r.height }];
      }),
    );
    if (boxes.length === 4) return boxes;
  }
  throw new Error('never saw a full trick on the felt');
}

test.describe('phone layout', () => {
  test('bridge: every call button is on screen and tappable during the auction', async ({ page }) => {
    await openFresh(page, '/?seed=28');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('dialog').getByRole('button', { name: /bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const picker = page.getByRole('group', { name: 'Auction call picker' });
    await expect(picker).toBeVisible({ timeout: 15_000 });
    const viewport = page.viewportSize()!;
    // The picker shows the three lowest levels still open and leaves the
    // seats in view above it (smoke test 2026-12-08: all seven levels hid the
    // table); the rest are one tap away.
    const pickerBox = (await picker.boundingBox())!;
    expect(pickerBox.height, 'the picker takes over half the screen').toBeLessThan(viewport.height / 2);
    await expect(picker.getByRole('button', { name: 'Bid 7 no-trump', exact: true })).toBeHidden();
    const seatName = page.locator('.t-felt-north').first();
    const seatBox = (await seatName.boundingBox())!;
    expect(seatBox.y + seatBox.height, 'the north seat is under the picker').toBeLessThanOrEqual(pickerBox.y + 1);
    // The deal is a movement (3.6.0): the cards cross the picker on their way to the hand, so wait until they have landed.
    await expect
      .poll(() => page.evaluate(() => {
        const fan = document.querySelector('.t-fan');
        return fan?.firstElementChild ? fan.firstElementChild.getBoundingClientRect().y - fan.getBoundingClientRect().y : -1;
      }))
      .toBeGreaterThanOrEqual(0);
    for (const name of ['Bid 1 clubs', 'Bid 3 spades', 'Pass', 'Higher bids', 'Bid 4 spades', 'Bid 7 no-trump']) {
      if (name === 'Bid 4 spades') await picker.getByRole('button', { name: 'Higher bids' }).tap();
      const btn = picker.getByRole('button', { name, exact: true });
      const box = (await btn.boundingBox())!;
      expect(box.y + box.height, `${name} is below the screen`).toBeLessThanOrEqual(viewport.height);
      expect(box.y, `${name} is above the screen`).toBeGreaterThanOrEqual(0);
      // Nothing (the sticky hand) sits on top of the button's centre.
      const onTop = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label') ?? document.elementFromPoint(x!, y!)?.closest('button')?.textContent ?? null,
        [box.x + box.width / 2, box.y + box.height / 2],
      );
      expect(onTop, `${name} is covered`).not.toBeNull();
    }
    await noHorizontalScroll(page, 'bridge auction');
  });

  test('bridge: the call buttons hold still while a meaning shows, and a tapped bid is made', async ({ page }) => {
    // Smoke test 2026-12-08: a bid's meaning grew the picker by a line as it
    // appeared, the dock grows upward, and the tap landed between two buttons.
    await openFresh(page, '/?seed=28');
    await page.getByRole('dialog').getByRole('button', { name: /bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const picker = page.getByRole('group', { name: 'Auction call picker' });
    await expect(picker).toBeVisible({ timeout: 15_000 });
    const bids = picker.locator('button:not([disabled])[aria-label^="Bid "]');
    const first = bids.first();
    const name = (await first.getAttribute('aria-label'))!;
    const before = (await first.boundingBox())!;
    const count = await bids.count();
    for (let i = 0; i < count; i += 3) {
      await bids.nth(i).dispatchEvent('mouseover');
      const now = (await first.boundingBox())!;
      expect(Math.abs(now.y - before.y), `previewing bid ${i} moved the grid`).toBeLessThan(1);
      await bids.nth(i).dispatchEvent('mouseout');
    }
    // On a touch screen the first tap raises the call and says what it would mean, in a notice over the top of the
    // screen that takes no room from the box; the button holds still for the second tap, which makes the call (4.8).
    await first.tap();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('call-notice')).toContainText('Tap it again to make the call.');
    expect(Math.abs((await first.boundingBox())!.y - before.y), 'raising a call moved the grid').toBeLessThan(1);
    await noHorizontalScroll(page, 'bridge call raised');
    await first.tap();
    await expect(page.getByTestId('call-notice')).toHaveCount(0);
    // The lowest bid is never legal again once it has been made.
    await expect(picker.getByRole('button', { name, exact: true })).toHaveCount(0, { timeout: 15_000 });
  });

  test('take back: one slip on the dock, clear of the goal bar and the trick, and the hand holds still', async ({ page }) => {
    // Smoke test 2026-12-08: the misclick pill was fixed to the top of the
    // viewport, over the goal bar; the solo rewind was a second button in the
    // flow that pushed the hand down on every turn.
    await openFresh(page, '/?seed=7');
    await startWhist(page);
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    const first = page.getByRole('button', { name: /^Play / }).first();
    await expect(first).toBeVisible({ timeout: 15_000 });
    await tapToPlay(first);
    const clear = async (slip: Locator, what: string): Promise<void> => {
      // Measured at the top of the page, where a player who never scrolled sees it,
      // and in one frame: a tap scrolls the page, and the dock is sticky while the felt moves.
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === 't-play-in'));
      const box = (await slip.boundingBox())!;
      const goal = (await page.locator('.t-goal-bar').first().boundingBox())!;
      expect(overlap(box, goal), `${what} covers the goal bar`).toBe(false);
      // At rest: a card still flying in from its seat (`t-play-in`, 240 ms) can
      // cross the slip on its way, and the search bots now answer at any moment.
      await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === 't-play-in'));
      for (const el of await page.getByTestId('trick-card').all()) {
        const card = await el.locator('> div').first().boundingBox();
        if (card) expect(overlap(box, card), `${what} covers a card of the trick`).toBe(false);
      }
      expect(box.x + box.width, `${what} runs off the screen`).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(box.height).toBeGreaterThanOrEqual(44);
    };
    // The misclick window: a second and a half after our own card.
    const windowSlip = page.getByRole('button', { name: 'Take back your last move', exact: true });
    await expect(windowSlip).toBeVisible();
    await clear(windowSlip, 'the misclick slip');
    // Our next turn: the same slip, counting what the hand has left.
    const rewind = page.getByRole('button', { name: /^Take back your last move \(\d left this hand\)$/ });
    await expect(rewind).toBeVisible({ timeout: 20_000 });
    await clear(rewind, 'the rewind slip');
    // Out of the flow: it takes no room in the dock, so nothing under it moves.
    expect(await rewind.evaluate((el) => getComputedStyle(el.parentElement!).position)).toBe('absolute');
    await expect(page.getByRole('group', { name: /Your hand: 12 cards/ })).toBeInViewport({ ratio: 1 });
  });

  test('local play fits: table, fan in reach, tap targets, four cards apart', async ({ page }) => {
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'table');

    // The fan is on screen at scroll 0 — sticky along the bottom edge.
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    const viewport = page.viewportSize()!;
    const fanBox = (await fan.boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(fanBox.y).toBeGreaterThanOrEqual(0);
    // Thirteen cards in at most two rows.
    const cards = fan.locator(':scope > div');
    await expect(cards).toHaveCount(13);
    const tops = new Set<number>();
    for (const c of await cards.all()) {
      const b = (await c.boundingBox())!;
      tops.add(Math.round(b.y));
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    expect(tops.size).toBeLessThanOrEqual(2);

    const boxes = await fullTrickBoxes(page);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap`).toBe(false);
      }
    }
    await noHorizontalScroll(page, 'table mid-trick');
  });

  test('four cards stay apart at 320 px too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'table at 320');
    const boxes = await fullTrickBoxes(page);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap at 320`).toBe(false);
      }
    }
  });

  test('scores and history open in a sheet over the table, and close again', async ({ page }) => {
    await openFresh(page);
    await startWhist(page);
    // Folded away below lg: nothing scrolls under the hand.
    await expect(page.getByRole('complementary', { name: 'Scores and history' })).toBeHidden();
    await page.getByRole('banner').getByRole('button', { name: 'Scores' }).click();
    const sheet = page.getByRole('dialog', { name: 'Scores and history' });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    await noHorizontalScroll(page, 'log sheet');
    await sheet.getByRole('button', { name: 'Back to the table' }).click();
    await expect(sheet).not.toBeVisible();
  });

  test('the Settings modal fits the screen on every tab', async ({ page }) => {
    await openFresh(page);
    await startWhist(page);
    await page.getByRole('button', { name: /settings/i }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    const viewport = page.viewportSize()!;
    // The six tabs stand in one row: a second row would push every tab's content down.
    const tops = await dialog.getByRole('button', { name: /^(rules|game|bots|visual|network|save)$/i }).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops).toHaveLength(6);
    expect(new Set(tops).size, `tab tops ${tops.join(', ')}`).toBe(1);
    for (const tab of ['rules', 'game', 'bots', 'visual', 'network', 'save']) {
      await dialog.getByRole('button', { name: new RegExp(`^${tab}$`, 'i') }).click();
      const box = (await dialog.boundingBox())!;
      expect(box.x, `${tab}: modal starts off-screen`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${tab}: modal wider than the screen`).toBeLessThanOrEqual(viewport.width);
      await noHorizontalScroll(page, `settings / ${tab}`);
      // The three tabs of switches fit the screen (the leftovers pass); the rules' text and the network form may scroll.
      if (tab === 'game' || tab === 'bots' || tab === 'visual') {
        const over = await dialog.evaluate((el) => Math.max(el.scrollHeight - el.clientHeight, (el.parentElement?.scrollHeight ?? 0) - (el.parentElement?.clientHeight ?? 0)));
        expect(over, `${tab}: the dialog scrolls by ${over}px`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('the trick area and the fan are on screen together while a trick is in play', async ({ page }) => {
    // The fan sticks to the bottom; the felt above it must still show the
    // cards being played without a scroll (R16: a header that wraps to three
    // rows on a phone used to push the trick area under the fan).
    await openFresh(page);
    await startWhist(page);
    await tapToPlay(page.getByRole('button', { name: /^Play / }).first());
    const trick = page.getByTestId('trick-card').first();
    await expect(trick).toBeVisible({ timeout: 15_000 });
    const viewport = page.viewportSize()!;
    const fanBox = (await page.getByRole('group', { name: /Your hand: \d+ cards/ }).boundingBox())!;
    const trickBox = (await trick.boundingBox())!;
    expect(trickBox.y).toBeGreaterThanOrEqual(0);
    expect(trickBox.y + trickBox.height, 'the trick card must sit above the fan').toBeLessThanOrEqual(fanBox.y + 1);
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(viewport.height + 1);
  });

  test('an upright phone is one screen through a trick, and the felt holds still as a card is armed', async ({ page }) => {
    // 390 × 664 is a phone in Safari with its bars showing. The table there used
    // to scroll, with the hand's dock lying over the foot of the felt; and the
    // line over the hand ("Must follow", "Tap it again to play") resized the felt
    // as it came and went, moving the trick under the eye.
    await openFresh(page);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await openBackRoom(page);
    await page.getByRole('button', { name: /whist/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    // The first-run question answered: under it (one hand, once a game) a phone this short still scrolls by its height.
    await page.getByRole('button', { name: 'I know it' }).click();
    const fan = page.getByRole('group', { name: /Your hand: \d+ cards/ });
    const felt = page.locator('.t-felt').first();
    const legal = page.getByRole('button', { name: /^Play / }).first();
    await expect(legal).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page does not scroll').toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'a card flying in does not widen the page').toBeLessThanOrEqual(0);
    const before = (await felt.boundingBox())!;
    await legal.click();
    await expect(legal).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Tap it again to play')).toBeVisible();
    const armed = (await felt.boundingBox())!;
    expect(armed.y, 'the felt does not move when a card is armed').toBe(before.y);
    expect(armed.height, 'the felt does not resize when a card is armed').toBe(before.height);
    await legal.click();
    const fanBox = (await fan.boundingBox())!;
    for (const card of await page.getByTestId('trick-card').all()) {
      const box = await card.locator('> div').first().boundingBox();
      if (box) expect(box.y + box.height, 'a trick card must sit above the hand').toBeLessThanOrEqual(fanBox.y + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page does not scroll mid-trick').toBeLessThanOrEqual(0);
  });

  test('bridge: the three seats stand whole above the call box', async ({ page }) => {
    // The call box rides over the hand; with the trick's row kept open under it,
    // the box lay over the foot of the felt and cut through West and East.
    await openFresh(page);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const picker = page.getByRole('group', { name: 'Auction call picker' });
    await expect(picker).toBeVisible({ timeout: 10_000 });
    const top = (await picker.boundingBox())!.y;
    const seats = page.locator('.t-felt .t-pod');
    await expect(seats).toHaveCount(3);
    for (const seat of await seats.all()) {
      const box = (await seat.boundingBox())!;
      expect(box.y, 'a seat is on screen').toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, 'a seat ends above the call box').toBeLessThanOrEqual(top + 1);
    }
  });

  test('the hand summary: names in one line each, and its buttons in reach sideways', async ({ page }) => {
    // Romanian Whist opens on a one-card hand, so its summary is a tap away.
    // A long name over a column used to break mid-word ("Omnopo / n"): the names now run down the side; sideways,
    // the summary's buttons hung 17 px below the screen.
    await openFresh(page);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^The back room/ }).click();
    await page.getByRole('button', { name: /romanian whist/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const summary = page.getByRole('dialog', { name: 'Hand complete' });
    for (let i = 0; i < 40 && !(await summary.isVisible()); i++) {
      const bid = page.getByRole('button', { name: /^Bid \d+$/ }).first();
      const card = page.getByRole('button', { name: /^Play / }).first();
      if (await bid.isVisible()) await bid.click();
      else if (await card.isVisible()) await tapToPlay(card);
      else await page.waitForTimeout(250);
    }
    await expect(summary).toBeVisible();
    // The names run down the side of the score sheet (2026-12-14), each on one line and whole.
    const names = summary.locator('.t-tally-name');
    expect(await names.count()).toBeGreaterThanOrEqual(4);
    for (const name of await names.all()) {
      const [lines, own, cell] = await name.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [range.getClientRects().length, el.scrollWidth, el.clientWidth];
      });
      expect(lines, 'a name is one line').toBe(1);
      expect(own, 'a name fits its column').toBeLessThanOrEqual(cell! + 1);
    }
    // And the sheet's columns fit the phone: nothing runs off its right edge.
    const [sheetWide, sheetBox] = await summary.locator('.t-tally').evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(sheetWide, 'the score sheet fits the dialog').toBeLessThanOrEqual(sheetBox! + 1);
    await page.setViewportSize({ width: 844, height: 340 });
    const next = summary.getByRole('button', { name: /^next hand$/i });
    await expect.poll(async () => { const b = (await next.boundingBox())!; return b.y + b.height; }, { message: 'Next hand is on screen sideways' }).toBeLessThanOrEqual(340);
  });

  test('a laptop (1280 × 800), the hand summary: the deal is a compass three hands tall, in type the size of the sheet', async ({ page }) => {
    // From play, 2026-12-14: "the whole hand use of space is quite poor, especially with the huge font in the
    // panel to the left". The four hands stood two tall in small type at the top of an empty column.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^The back room/ }).click();
    await page.getByRole('button', { name: /romanian whist/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const summary = page.getByRole('dialog', { name: 'Hand complete' });
    for (let i = 0; i < 40 && !(await summary.isVisible()); i++) {
      const bid = page.getByRole('button', { name: /^Bid \d+$/ }).first();
      const card = page.getByRole('button', { name: /^Play / }).first();
      if (await bid.isVisible()) await bid.click();
      else if (await card.isVisible()) await tapToPlay(card);
      else await page.waitForTimeout(250);
    }
    await expect(summary).toBeVisible();
    const hands = summary.getByRole('group', { name: /'s hand: \d+ cards$/ });
    await expect(hands).toHaveCount(4);
    // DOM order: across, left, right, the player's own.
    const [north, west, east, south] = (await Promise.all((await hands.all()).map((h) => h.boundingBox()))) as [Box, Box, Box, Box];
    expect(north.y + north.height, 'partner stands over the side hands').toBeLessThanOrEqual(west.y + west.height / 2);
    expect(south.y, 'you stand under them').toBeGreaterThanOrEqual(east.y + east.height / 2);
    expect(west.x + west.width, 'left of the middle hands').toBeLessThanOrEqual(north.x + 1);
    expect(east.x, 'right of them').toBeGreaterThanOrEqual(north.x + north.width - 1);
    const px = (sel: string): Promise<number> => summary.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const [deal, name, total] = [await px('.t-deal-suit'), await px('.t-tally-name'), await px('.t-tally-total')];
    expect(deal, `the deal's type (${deal}px) beside a name of the sheet (${name}px)`).toBeGreaterThanOrEqual(name * 0.75);
    expect(total, `the sheet's largest figure (${total}px) beside the deal's type`).toBeLessThanOrEqual(deal * 1.7);
    expect(await summary.evaluate((el) => el.scrollHeight - el.clientHeight), 'the summary does not scroll').toBeLessThanOrEqual(1);
  });

  for (const look of ['parlor', 'ledger']) {
    test(`bridge: the bid card stands on its own ground and its page does not scroll (${look})`, async ({ page }) => {
      // New York has a clear panel: the card's text lay over the table. And a phone's page was
      // two or three rows of thirty-one; a page now fills the screen and never runs past it.
      await page.addInitScript((l) => {
        if (!localStorage.getItem('trystero:v1')) localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look: l } }));
      }, look);
      await page.goto('/');
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
      await page.getByRole('button', { name: /^bridge/i }).first().click();
      await page.getByRole('button', { name: /^begin$/i }).click();
      await page.getByRole('button', { name: 'I know it' }).click();
      await page.getByRole('button', { name: /'s bid card:/ }).first().click();
      const card = page.getByRole('dialog', { name: /bid card$/ });
      await expect(card).toBeVisible();
      await expect(card.getByText(/^Page 1 of \d+$/)).toBeVisible();
      const seen = await card.evaluate((d) => {
        const box = d.parentElement!;
        const alpha = (c: string) => (c.startsWith('rgba') ? Number(c.slice(5, -1).split(',')[3]) : c === 'transparent' ? 0 : 1);
        const pages = Number(/of (\d+)/.exec(d.textContent ?? '')?.[1] ?? 99);
        return { over: box.scrollHeight - box.clientHeight, alpha: alpha(getComputedStyle(d).backgroundColor), pages };
      });
      expect(seen.alpha, 'the card is opaque').toBe(1);
      expect(seen.over, 'the page does not scroll').toBeLessThanOrEqual(1);
      expect(seen.pages, 'a page holds a screenful').toBeLessThanOrEqual(20);
    });
  }

  test('a laptop window (1280 × 800): the game list is set smaller until the screen holds it', async ({ page }) => {
    // Twenty games in three columns ran a row or two past the window, behind a scrollbar.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('group', { name: 'Pinochle' })).toBeVisible();
    const over = await dialog.evaluate((d) => {
      const box = d.parentElement!;
      return Math.max(box.scrollHeight - box.clientHeight, document.documentElement.scrollHeight - window.innerHeight);
    });
    expect(over, 'the game picker does not scroll').toBeLessThanOrEqual(0);
    const last = (await page.getByRole('group', { name: 'Pinochle' }).boundingBox())!;
    expect(last.y + last.height, 'the last game is on the screen').toBeLessThanOrEqual(800);
  });

  test('an upright iPad (820 × 1180): the header is one row', async ({ page }) => {
    // The three buttons used to wrap under the wordmark, a row the table then lacked.
    await page.setViewportSize({ width: 820, height: 1180 });
    await openFresh(page);
    await startWhist(page);
    const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    const settings = (await page.getByRole('banner').getByRole('button', { name: /^settings$/i }).boundingBox())!;
    expect(settings.y, 'Settings is beside the wordmark, not under it').toBeLessThan(title.y + title.height);
    await noHorizontalScroll(page, 'upright tablet');
  });

  test('a laptop (1280 × 720): the first-run question stands in the header, and the table does not move when it leaves', async ({ page }) => {
    // On the one-screen table the question's row was taken from the felt for the
    // first trick and given back after it.
    await page.setViewportSize({ width: 1280, height: 720 });
    await openFresh(page);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await openBackRoom(page);
    await page.getByRole('button', { name: /whist/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const know = page.getByRole('button', { name: 'I know it' });
    await expect(know).toBeVisible();
    await expect(page.getByRole('banner').getByRole('button', { name: 'I know it' })).toBeVisible();
    const felt = page.locator('.t-felt').first();
    const before = (await felt.boundingBox())!;
    await know.click();
    await expect(know).toHaveCount(0);
    const after = (await felt.boundingBox())!;
    expect(after.y).toBe(before.y);
    expect(after.height).toBe(before.height);
  });

  for (const [w, h] of [[375, 553], [360, 640], [390, 700], [412, 760], [360, 780]] as const) {
    test(`a ${w} × ${h} phone is one screen in Paris, New York and London, header in one row`, async ({ page }) => {
      // Each height tier had its own leak: under 600 px the smallest phones, 600 to 700 London's marquee and
      // rail, and from 700 up (a phone in Chrome with its bars showing) the trick's row held 240 px whatever
      // was left, so the page ran 45 to 80 px long with the hand's dock over the felt's foot.
      await page.setViewportSize({ width: w, height: h });
      for (const look of ['parlor', 'ledger', 'theatre']) {
        await page.goto('about:blank');
        await page.addInitScript((look) => {
          window.sessionStorage.clear();
          window.localStorage.clear();
          window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look } }));
        }, look);
        await page.goto('/');
        await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
        await openBackRoom(page);
        await page.getByRole('button', { name: /whist/i }).first().click();
        await page.getByRole('button', { name: /^begin$/i }).click();
        await page.getByRole('button', { name: 'I know it' }).click();
        await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 15_000 });
        await noHorizontalScroll(page, `${look} at ${w}`);
        // What stands where, for the message: a failure names the part that grew.
        const parts = await page.evaluate(() => ['.t-shell > header', '.t-goal-bar', '.t-felt', '.t-felt-trick', '.t-fan-dock'].map((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          return `${sel} ${r ? `${Math.round(r.top)}+${Math.round(r.height)}` : 'none'}`;
        }).join(', '));
        expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `${look}: the page does not scroll (${parts})`).toBeLessThanOrEqual(0);
        const tops = await page.getByRole('banner').getByRole('button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(new Set(tops).size, `${look}: the header's buttons are in one row`).toBe(1);
        const hand = await page.getByRole('button', { name: /^Play |^[2-9AKQJ10]+ of /i }).evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
        expect(hand, `${look}: thirteen cards are two rows at most`).toBeLessThanOrEqual(2);
      }
    });
  }

  for (const [width, height, floor] of [[1280, 800, 130], [820, 1180, 130]] as const) {
    test(`a ${width} × ${height} window: the cards in play are ${floor} px tall or more, apart, inside the felt and under the seats`, async ({ page }) => {
      // They were 79 × 111 px at 1280 × 800: the side seats stood either side of the trick and the cards had
      // the third of the felt between them. The seats are one row now and the trick one row under it (play.css).
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      for (const look of ['parlor', 'ledger', 'theatre'] as const) {
        await page.goto('about:blank');
        await page.addInitScript((look) => {
          window.sessionStorage.clear();
          window.localStorage.clear();
          window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { look } }));
        }, look);
        await page.goto('/');
        await startWhist(page);
        const boxes = await fullTrickBoxes(page);
        const felt = (await page.locator('.t-felt').boundingBox())!;
        const seats = await page.locator('.t-felt-west .t-pod, .t-felt-north .t-pod, .t-felt-east .t-pod').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().bottom)));
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]!;
          expect(b.height, `${look}: trick card ${i} is ${b.height}px tall`).toBeGreaterThanOrEqual(floor);
          expect(b.height, `${look}: trick card ${i} is in step with the hand, not double it`).toBeLessThanOrEqual(height * 0.2);
          expect(b.x >= felt.x && b.x + b.width <= felt.x + felt.width && b.y + b.height <= felt.y + felt.height, `${look}: trick card ${i} lies inside the felt`).toBe(true);
          expect(b.y, `${look}: trick card ${i} is under the row of seats`).toBeGreaterThanOrEqual(seats - 1);
          for (let j = i + 1; j < boxes.length; j++) expect(overlap(b, boxes[j]!), `${look}: trick cards ${i} and ${j} overlap`).toBe(false);
        }
        // Each card lies toward the seat that played it: across the row west, north, the player's own, east, with
        // north's a step up, the player's the same step down and the side seats' level between them.
        const [w, n, own, e] = [...boxes].sort((a, b) => a.x - b.x) as [Box, Box, Box, Box];
        expect(Math.abs(w.y - e.y), `${look}: west's and east's cards are level`).toBeLessThanOrEqual(1);
        expect(w.y - n.y, `${look}: north's card stands higher than the side seats'`).toBeGreaterThanOrEqual(10);
        expect(Math.abs(w.y - n.y - (own.y - w.y)), `${look}: the player's card is as far down as north's is up`).toBeLessThanOrEqual(2);
        expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `${look}: the page does not scroll`).toBeLessThanOrEqual(0);
      }
    });
  }

  test('a short laptop (1366 × 650): the four cards of a trick stand apart, each 105 px tall or more', async ({ page }) => {
    // In the cross (the far card over the player's own) the row's 150 px left each card 62 px beside a hand
    // of 115. They are one row under the row of seats now, each seat one line (play.css): 123 px in Paris, in step with the hand's 115.
    await page.setViewportSize({ width: 1366, height: 650 });
    await openFresh(page);
    await startWhist(page);
    const boxes = await fullTrickBoxes(page);
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i]!.height, `trick card ${i} is ${boxes[i]!.height}px tall`).toBeGreaterThanOrEqual(105);
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap`).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  });

  test('a laptop (1280 × 800), Bridge: the bid grid fills its frame and the three calls stand inside it', async ({ page }) => {
    // The grid's buttons were 61 × 30 px in a frame the grid filled less than half of (the 2026-12-14 audit).
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page, '/?seed=1');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const box = page.getByRole('group', { name: 'Auction call picker' });
    await expect(box).toBeVisible({ timeout: 20_000 });
    const frame = (await box.boundingBox())!;
    const bid = (await box.getByRole('button', { name: /^Bid 7 /i }).last().boundingBox())!;
    expect(bid.width, `a bid button is ${bid.width}px wide`).toBeGreaterThanOrEqual(80);
    for (const name of [/^pass/i, /^double/i, /^redouble/i]) {
      const b = (await box.getByRole('button', { name }).first().boundingBox())!;
      expect(b.x, 'a call starts right of the grid').toBeGreaterThanOrEqual(bid.x + bid.width);
      expect(b.x + b.width, 'a call ends inside the frame').toBeLessThanOrEqual(frame.x + frame.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  });

  test('a laptop (1280 × 800), Hearts: the cards chosen to pass stand on the felt, above the hand', async ({ page }) => {
    // The felt stood empty over a tray that held the hand, the count and the button.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page, '/?seed=1');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^hearts/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const hand = page.getByRole('group', { name: /^Pass 3 cards/ }).getByRole('button', { name: /^Pass / });
    await expect(hand).toHaveCount(13, { timeout: 20_000 });
    const commit = page.getByRole('button', { name: 'Commit' });
    await expect(commit).toBeDisabled();
    for (const i of [0, 5, 12]) await hand.nth(i).click();
    const laid = page.locator('.t-felt-trick .t-pass-slot[data-filled]');
    await expect(laid).toHaveCount(3);
    const up = (await laid.first().boundingBox())!;
    const own = (await hand.first().boundingBox())!;
    expect(up.height, 'a card laid out is as tall as a card in the hand').toBeGreaterThanOrEqual(own.height);
    expect(up.y + up.height, 'the cards laid out are above the hand').toBeLessThanOrEqual(own.y);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    // A tap on its place in the hand takes a card back.
    await hand.nth(5).click();
    await expect(laid).toHaveCount(2);
    await expect(commit).toBeDisabled();
    await hand.nth(5).click();
    await commit.click();
    await expect(page.getByRole('button', { name: /^Play / }).first()).toBeVisible({ timeout: 20_000 });
  });

  test('a laptop (1280 × 800): the Settings tabs stay where they are from tab to tab', async ({ page }) => {
    // Centred, the dialog was a different height on each tab and the tabs moved under the pointer.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page);
    await startWhist(page);
    await page.getByRole('button', { name: /^settings$/i }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    const tabs = dialog.locator('button.rounded-t-md');
    const first = (await tabs.first().boundingBox())!;
    for (let i = 1; i < (await tabs.count()); i++) {
      await tabs.nth(i).click();
      expect((await tabs.first().boundingBox())!.y, `the tabs' row after tab ${i}`).toBeCloseTo(first.y, 0);
    }
  });

  test('a short laptop (1366 × 650), Bridge: the column does not scroll in play, and a side dummy is clear of Take back', async ({ page }) => {
    // The auction, the score and the last trick stood 435 px in a column of 330, and the dummy's fourth suit lay
    // under the Take back slip. A tight column closes up (play.css) and a side dummy starts at the felt's top.
    await page.setViewportSize({ width: 1366, height: 650 });
    await openFresh(page, '/?seed=1');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const pass = page.getByRole('button', { name: /^pass$/i }).first();
    const play = page.getByRole('button', { name: /^Play / }).first();
    // Pass until the auction is over (a seeded table: the bots bid the same way each run).
    await expect(async () => {
      if (await play.count()) return;
      if (await pass.isVisible()) await pass.click({ timeout: 1000 }).catch(() => undefined);
      await expect(play).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 45_000 });
    // The opening lead (a touch device: tap, then confirm); the dummy is laid down after it.
    await tapToPlay(play);
    await expect(page.locator('.t-felt .t-dummy')).toBeVisible({ timeout: 20_000 });
    const column = page.locator('aside.t-log');
    await expect(async () => {
      const over = await column.evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(over, 'the column does not scroll').toBeLessThanOrEqual(1);
    }).toPass({ timeout: 5000 });
    await expect(page.getByRole('group', { name: 'Match score' })).toBeInViewport({ ratio: 1 });
    const dummy = page.locator(".t-felt :is(.t-felt-west, .t-felt-east) [aria-label*=' hand (']");
    const slip = page.locator('.t-slip');
    if ((await dummy.count()) > 0 && (await slip.count()) > 0) {
      const d = (await dummy.first().boundingBox())!;
      const s = (await slip.first().boundingBox())!;
      expect(overlap(d, s), 'Take back does not lie over the dummy').toBe(false);
    }
  });

  test('a 1280 × 800 window, Bridge: the dummy is a hand of cards 60 px wide or more, inside the felt and clear of the trick', async ({ page }) => {
    // The dummy was four rows of rank chips 26 px square inside its seat. It lies as cards now (play.css,
    // `t-dummy`): columns down its side of the felt, the last card of each suit a whole face.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFresh(page, '/?seed=1');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^bridge/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const pass = page.getByRole('button', { name: /^pass$/i }).first();
    const play = page.getByRole('button', { name: /^Play / }).first();
    await expect(async () => {
      if (await play.count()) return;
      if (await pass.isVisible()) await pass.click({ timeout: 1000 }).catch(() => undefined);
      await expect(play).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 45_000 });
    // The dummy is laid down once the opening lead is made (a touch device: tap, then confirm).
    await tapToPlay(play);
    const dummy = page.locator('.t-felt .t-dummy');
    await expect(dummy).toBeVisible();
    const felt = (await page.locator('.t-felt').boundingBox())!;
    const d = (await dummy.boundingBox())!;
    expect(d.x >= felt.x && d.x + d.width <= felt.x + felt.width && d.y + d.height <= felt.y + felt.height, 'the dummy lies inside the felt').toBe(true);
    const faces = await dummy.locator('.t-dummy-card:last-of-type').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height })));
    expect(faces.length, 'a suit that has cards ends in a whole card').toBeGreaterThan(0);
    for (const f of faces) {
      expect(f.w, `a dummy card is ${f.w}px wide`).toBeGreaterThanOrEqual(60);
      expect(f.h, 'the last card of a suit shows its face').toBeGreaterThan(f.w);
    }
    const tricks = await page.getByTestId('trick-card').evaluateAll((els) => els.map((e) => { const r = e.firstElementChild!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
    for (const t of tricks) {
      expect(overlap(d, t), 'a card in play does not lie over the dummy').toBe(false);
      expect(t.height, `a card in play is ${t.height}px tall`).toBeGreaterThanOrEqual(120);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page does not scroll').toBeLessThanOrEqual(0);
  });

  test('a table of six on a 1024 × 768 tablet: every seat is the same height, nothing spills out of a seat, and a card in play is clear of them', async ({ page }) => {
    // Five seats share the felt's width beside the column, about 110 px each (play.css, the last block): the name
    // has the line (no seat letter, no remark) and a bid stands over its tricks. Before, "Bid: 0 · 0 taken" ran
    // over the next seat and a remark made one seat four lines tall beside one of two.
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('six')) return;
      sessionStorage.setItem('six', '1');
      localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { tableSize: { ohHell: 6 }, botSpeed: 'fast' } }));
    });
    await page.goto('/?seed=5');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await openBackRoom(page);
    await page.getByRole('button', { name: /^oh hell/i }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    await page.getByRole('button', { name: 'I know it' }).click();
    const bid = page.getByRole('button', { name: /^(bid )?0$/i }).first();
    const play = page.getByRole('button', { name: /^Play / }).first();
    await expect(async () => {
      if (await play.count()) return;
      if (await bid.isVisible()) await bid.click({ timeout: 1000 }).catch(() => undefined);
      await expect(play).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 45_000 });
    await tapToPlay(play);
    await expect(page.getByTestId('trick-card').first()).toBeVisible();
    // The regulars' names are drawn afresh for each table, so the layout is measured with the longest in the
    // pool (twelve letters) in every seat: a run that happened to draw one used to fail where the others passed.
    await page.locator('.t-felt .t-pod .t-seat-name').evaluateAll((els) => { for (const e of els) e.textContent = 'Spongiatosta'; });
    const names = await page.locator('.t-felt .t-pod .t-seat-name').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of names) expect(h, 'a twelve-letter name keeps to one line').toBeLessThan(30);
    const pods = await page.locator('.t-felt :is(.t-felt-west, .t-felt-north, .t-felt-east) .t-pod').evaluateAll((els) =>
      els.map((e) => { const r = e.getBoundingClientRect(); return { h: Math.round(r.height), bottom: r.bottom, spills: e.scrollWidth > e.clientWidth + 1 }; }));
    expect(pods).toHaveLength(5);
    for (const p of pods) {
      expect(p.spills, 'a seat holds its own figures').toBe(false);
      expect(Math.abs(p.h - pods[0]!.h), `the seats are one height (${pods.map((q) => q.h).join(', ')})`).toBeLessThanOrEqual(6);
    }
    const tops = await page.getByTestId('trick-card').evaluateAll((els) => els.map((e) => e.firstElementChild!.getBoundingClientRect().top));
    for (const t of tops) expect(t, 'a card in play lies under the seats').toBeGreaterThanOrEqual(Math.max(...pods.map((p) => p.bottom)) - 1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page does not scroll').toBeLessThanOrEqual(0);
  });

  test('a phone held sideways is one screen (844 × 390)', async ({ page }) => {
    // The sideways table (play.css): the header's buttons share the goal bar's
    // line, the seats flank the trick, the hand is one row along the bottom,
    // and nothing scrolls. (It used to ask the player to turn the phone upright.)
    await page.setViewportSize({ width: 844, height: 390 });
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'landscape table');
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    // The lazy stylesheet has arrived once the felt takes the sideways grid.
    const felt = page.locator('.t-felt').first();
    await expect.poll(() => felt.evaluate((el) => getComputedStyle(el).gridTemplateAreas)).toMatch(/"north trick east" "west trick south"/);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page does not scroll').toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'a card flying in does not widen the page').toBeLessThanOrEqual(0);
    const fanBox = (await fan.boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(390 + 1);
    // Thirteen cards in one row.
    const tops = await fan.locator('[data-card]').evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().top)))]);
    expect(tops).toHaveLength(1);
    // The header's buttons and the goal bar share the top line without touching.
    const goal = (await page.getByTestId('goal-bar').boundingBox())!;
    const games = (await page.getByRole('button', { name: /^(Change game|Games)$/ }).boundingBox())!;
    expect(goal.x + goal.width).toBeLessThanOrEqual(games.x);
    expect(Math.abs(goal.y - games.y)).toBeLessThan(12);
    // Every card of the trick, not only the led one, is above the fan: play
    // until a trick is complete and check all four.
    const boxes = await fullTrickBoxes(page);
    for (const box of boxes) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, 'a trick card must sit above the fan').toBeLessThanOrEqual(fanBox.y + 1);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `trick cards ${i} and ${j} overlap sideways`).toBe(false);
      }
    }
  });

  test('an iPad on its side (1080 × 740): thirteen cards in one row, in view, with the trick above them', async ({ page }) => {
    // The clarity pass (2026-12-08): the hand docks to the bottom edge at every
    // size and its cards size themselves to one row; a short, wide screen
    // trims the felt so the trick in play is not under the hand.
    await page.setViewportSize({ width: 1080, height: 740 });
    await openFresh(page);
    await startWhist(page);
    await noHorizontalScroll(page, 'tablet landscape table');
    const fan = page.getByRole('group', { name: /Your hand: 13 cards/ });
    await expect(fan).toBeVisible();
    const fanBox = (await fan.boundingBox())!;
    expect(fanBox.y + fanBox.height, 'the hand is on screen without a scroll').toBeLessThanOrEqual(740 + 1);
    // Cards only: the fan also holds the zero-size gaps between suits.
    const tops = await fan.locator(':scope > div').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops).toHaveLength(13);
    expect(new Set(tops).size, 'thirteen cards sit in one row').toBe(1);
    // Trump is named on the goal bar at every width, not only in the score column.
    await expect(page.getByTestId('goal-bar')).toContainText(/Trump\s*[♠♥♦♣]/);
    const trick = page.getByTestId('trick-card').first();
    await expect(trick).toBeVisible({ timeout: 15_000 });
    const trickBox = (await trick.boundingBox())!;
    expect(trickBox.y + trickBox.height, 'the trick card sits above the hand').toBeLessThanOrEqual(fanBox.y + 1);
  });

  // 4.9 comfort: with Largest text on the smallest phone the hand took three rows (the row's margins are in rem
  // and grew, the cards did not shrink) and Spades' bidding ran 131 px past the screen. A player past their first
  // hand (the level is set): the first-run question adds its own height for the one hand it shows (ROADMAP).
  test('Five Hundred on a 375 × 667 phone: misère and pass share a line and the auction stays on the screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(() => {
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { bots: 3, gameId: 'fiveHundred', density: { fiveHundred: 'play' } } }));
    });
    await page.goto('/?seed=11');
    await openBackRoom(page);
    await page.getByRole('dialog').getByRole('button', { name: /^Five Hundred/ }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const pass = page.getByRole('button', { name: /^Pass/ });
    await expect(pass).toBeVisible({ timeout: 15_000 });
    const top = async (name: RegExp) => Math.round((await page.getByRole('button', { name }).first().boundingBox())!.y);
    expect(await top(/^Bid misère/), 'misère stands on the line of pass').toBe(await top(/^Pass/));
    const over = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(over, 'the page does not scroll by a row of buttons').toBeLessThanOrEqual(24);
  });

  test('Largest text on a 375 × 667 phone: the hand is two rows and the bidding stays on the screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(() => {
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: { bots: 3, gameId: 'spades', textSize: 'largest', density: { spades: 'play' } } }));
    });
    await page.goto('/?seed=11');
    await page.getByRole('dialog').getByRole('button', { name: /^Spades/ }).first().click();
    await page.getByRole('button', { name: /^begin$/i }).click();
    const fan = page.getByLabel(/Your hand: 13 cards/);
    await expect(fan).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bid 3' })).toBeVisible({ timeout: 15_000 });
    const tops = await fan.locator(':scope > div').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().width > 0).map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size, 'thirteen cards sit in two rows').toBe(2);
    // A browser's own font metrics move this by a few pixels; the fault was a whole row of cards.
    const over = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    // What stands where, for the message: the engines differ here, and a number alone does not say in what.
    const boxes = await page.evaluate(() =>
      ['.t-shell > header', '.t-goal-bar', '.t-goal-bar > [role=status]', '.t-felt', '.t-dock-tray', '.t-fan']
        .map((q) => {
          const r = document.querySelector(q)?.getBoundingClientRect();
          return r ? `${q} ${Math.round(r.top)}+${Math.round(r.height)}` : `${q} none`;
        })
        .join(' | '),
    );
    expect(over, `the page does not scroll by a row (${boxes})`).toBeLessThanOrEqual(24);
  });

  test('remote play fits: an invite link at phone width', async ({ page }) => {
    const id = `pw-m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const ws = `ws://127.0.0.1:${ROOM_PORT}/match/whist/${id}/ws`;
    await openFresh(page, `/#join?${new URLSearchParams({ ws, game: 'whist', from: 'Ada' }).toString()}`);
    // The join card fits too, then takes the seat.
    await expect(page.getByRole('dialog', { name: /join a game of whist/i })).toBeVisible({ timeout: 10_000 });
    await noHorizontalScroll(page, 'join card');
    await page.getByLabel('Your name').fill('Ben');
    await page.getByRole('button', { name: 'join the table' }).click();
    await expect(page.getByLabel(/Your hand: 13 cards/)).toBeVisible({ timeout: 15_000 });
    await noHorizontalScroll(page, 'remote table');
    const fanBox = (await page.getByLabel(/Your hand: 13 cards/).boundingBox())!;
    expect(fanBox.y + fanBox.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  });
});
